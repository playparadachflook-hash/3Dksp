/**
 * Khok Si Suphan Hospital 3D - Main Application Engine
 * Handles Three.js rendering, CSS2DRenderer pins, camera animations, and interior transitions.
 */
(function() {
  const K = window.KSS;
  const M = K.M;

  // Coordinate conversion: Scale image pixels to 3D world meters
  // Reference image: ~967 x 749 px. Origin (0,0) centered on hospital center.
  const SCALE = 0.15;
  const ORIGIN_X = 480;
  const ORIGIN_Y = 370;

  function toWorld(px, py) {
    return {
      x: (px - ORIGIN_X) * SCALE,
      z: (py - ORIGIN_Y) * SCALE
    };
  }

  // --- App State ---
  const state = {
    mode: 'exterior', // 'exterior' | 'interior'
    currentBuilding: null,
    selectedBuildingId: null,
    pinsVisible: true,
    intLabelsVisible: true,
    autoRotate: false,
    filterCategory: 'all',
    searchQuery: ''
  };

  // --- Three.js Setup ---
  const container = document.getElementById('scene');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1efe9);
  scene.fog = new THREE.FogExp2(0xf1efe9, 0.0055);

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 1, 1000);
  
  // Default Isometric Camera Position
  const defaultCam = {
    pos: new THREE.Vector3(75, 80, 95),
    target: new THREE.Vector3(0, 0, 5)
  };
  camera.position.copy(defaultCam.pos);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.outputEncoding = THREE.sRGBEncoding;
  container.appendChild(renderer.domElement);

  // Tone mapping for crisp architectural contrast
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  // CSS2DRenderer for Pin Markers & HTML Labels
  const labelRenderer = new THREE.CSS2DRenderer();
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.domElement.className = 'label-layer';
  document.body.appendChild(labelRenderer.domElement);

  // Controls
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2 - 0.06; // Prevent going underground
  controls.minDistance = 10;
  controls.maxDistance = 250;
  controls.target.copy(defaultCam.target);

  // --- Lighting (Ultra-Crisp Shadows & Defined Architectural Edges) ---
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.56);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.42);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffcf5, 1.48);
  sunLight.position.set(65, 125, 75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 300;
  const shadowRange = 82;
  sunLight.shadow.camera.left = -shadowRange;
  sunLight.shadow.camera.right = shadowRange;
  sunLight.shadow.camera.top = shadowRange;
  sunLight.shadow.camera.bottom = -shadowRange;
  sunLight.shadow.bias = -0.00015;
  sunLight.shadow.radius = 1.0;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x475569, 0.48);
  fillLight.position.set(-80, 55, -70);
  scene.add(fillLight);

  // Groups
  const exteriorGroup = new THREE.Group();
  scene.add(exteriorGroup);

  const interiorGroup = new THREE.Group();
  interiorGroup.visible = false;
  scene.add(interiorGroup);

  // Mappings for raycasting & pins
  const buildingMeshes = new Map();
  const pinObjects = new Map();
  let flagAnimationObj = null;

  // Helper to add sharp outline edges to a single mesh
  function addSharpEdges(mesh, color = 0x334155, threshold = 22) {
    if (!mesh || !mesh.geometry) return;
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, threshold),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 })
    );
    wire.userData.isEdge = true;
    mesh.add(wire);
  }

  // Helper to apply sharp edges to an entire 3D group (Guard, Shop, Carport, Sign, etc.)
  function addGroupEdges(group, color = 0x334155) {
    group.traverse(child => {
      if (child.isMesh && !child.userData?.shared && !child.userData?.hasEdge) {
        child.userData.hasEdge = true;
        addSharpEdges(child, color, 25);
      }
    });
  }

  // --- Build Exterior Hospital Grounds ---
  function initExterior() {
    // 1. Outside Surrounding Ground
    const groundGeo = new THREE.PlaneGeometry(360, 360);
    const groundMat = M.mat(0xdedad0, { roughness: 0.95 });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.12;
    groundMesh.receiveShadow = true;
    exteriorGroup.add(groundMesh);

    // 2. Rectangular Hospital Platform & Crisp Border Frame (กรอบสี่เหลี่ยมผืนผ้าชัดเจน)
    const pMin = toWorld(50, 50);
    const pMax = toWorld(910, 710);
    const rectW = Math.abs(pMax.x - pMin.x);
    const rectD = Math.abs(pMax.z - pMin.z);
    const centerX = (pMin.x + pMax.x) / 2;
    const centerZ = (pMin.z + pMax.z) / 2;

    // Raised Hospital Base Slab
    const baseSlab = M.box(
      exteriorGroup,
      rectW, 0.22, rectD,
      M.mat(0xf7ebe8, { roughness: 0.82 }),
      centerX, -0.09, centerZ
    );
    addSharpEdges(baseSlab, 0x475569);

    // Crisp 3D Perimeter Border Frame (ขอบกรอบสี่เหลี่ยมรอบโรงพยาบาล พร้อมช่องประตูทางเข้า-ออก)
    const borderMat = M.mat(0x475569, { roughness: 0.5 });
    const bThick = 0.7;
    const bHeight = 0.45;
    // Left & Right borders
    const bLeft = M.box(exteriorGroup, bThick, bHeight, rectD + bThick * 2, borderMat, pMin.x - bThick / 2, bHeight / 2 - 0.1, centerZ);
    const bRight = M.box(exteriorGroup, bThick, bHeight, rectD + bThick * 2, borderMat, pMax.x + bThick / 2, bHeight / 2 - 0.1, centerZ);

    // Top border with opening for West Perimeter Road
    const zTop = pMin.z - bThick / 2;
    const bTopLeft = M.box(exteriorGroup, 5.7, bHeight, bThick, borderMat, -62.35, bHeight / 2 - 0.1, zTop);
    const bTopRight = M.box(exteriorGroup, 118.2, bHeight, bThick, borderMat, 6.1, bHeight / 2 - 0.1, zTop);

    // Front/Bottom border with openings for West Gate (px: 105), Drivers Gate (px: 255), and Main Gate (px: 330)
    const zBottom = pMax.z + bThick / 2;
    const bBot1 = M.box(exteriorGroup, 5.7, bHeight, bThick, borderMat, -62.35, bHeight / 2 - 0.1, zBottom);
    const bBot2 = M.box(exteriorGroup, 16.0, bHeight, bThick, borderMat, -45.0, bHeight / 2 - 0.1, zBottom);
    const bBot3 = M.box(exteriorGroup, 4.5, bHeight, bThick, borderMat, -28.25, bHeight / 2 - 0.1, zBottom);
    const bBot4 = M.box(exteriorGroup, 84.2, bHeight, bThick, borderMat, 23.1, bHeight / 2 - 0.1, zBottom);
    [bLeft, bRight, bTopLeft, bTopRight, bBot1, bBot2, bBot3, bBot4].forEach(m => addSharpEdges(m, 0x1e293b));

    // 3. Main Access Roads (Seamless Unified Bold Black Roads - ถนนสีดำเส้นเดียวกันทั้งแนว เพื่อความสวยงาม)
    const roadMat = M.mat(0x141417, { roughness: 0.85 }); // Pure bold dark asphalt black
    const dashMat = M.mat(0xffffff, { roughness: 0.4 });  // Clean white road markings

    // Track unique road intersection/bend points for seamless rounded junction caps
    const renderedNodes = new Set();

    K.ROADS.forEach(road => {
      const hw = (road.w / 2);

      // Seamless rounded junction caps at nodes and bends (bridges intersections smoothly into one unified road)
      road.pts.forEach(pt => {
        const key = `${pt[0]},${pt[1]}`;
        if (!renderedNodes.has(key)) {
          renderedNodes.add(key);
          const p = toWorld(pt[0], pt[1]);
          M.cyl(exteriorGroup, hw, hw, 0.08, roadMat, p.x, 0.05, p.z, 24);
          M.box(exteriorGroup, road.w * 0.96, 0.08, road.w * 0.96, roadMat, p.x, 0.05, p.z);
        }
      });

      for (let i = 0; i < road.pts.length - 1; i++) {
        const p1 = toWorld(road.pts[i][0], road.pts[i][1]);
        const p2 = toWorld(road.pts[i + 1][0], road.pts[i + 1][1]);
        const dx = p2.x - p1.x;
        const dz = p2.z - p1.z;
        const len = Math.hypot(dx, dz);
        const ang = Math.atan2(dx, dz);

        // Continuous black asphalt road body
        const roadMesh = M.box(
          exteriorGroup,
          road.w, 0.08, len,
          roadMat,
          (p1.x + p2.x) / 2, 0.05, (p1.z + p2.z) / 2
        );
        roadMesh.rotation.y = ang;

        // Crisp white dashed center lines for road lane continuity (placed along straightaways)
        if (len > 4.5 && road.w >= 5.0) {
          const numDashes = Math.max(1, Math.floor(len / 4.5));
          const dashLen = Math.min(1.8, (len / numDashes) * 0.42);
          for (let d = 0; d < numDashes; d++) {
            const t = (d + 0.5) / numDashes;
            const cx = p1.x + dx * t;
            const cz = p1.z + dz * t;
            const dashMesh = M.box(
              exteriorGroup,
              0.32, 0.082, dashLen,
              dashMat,
              cx, 0.052, cz
            );
            dashMesh.rotation.y = ang;
          }
        }
      }
    });

    // 4. Construct Buildings & Features from KSS.BUILDINGS
    K.BUILDINGS.forEach(b => {
      const pos = toWorld(b.px, b.py);
      const bGroup = new THREE.Group();
      bGroup.position.set(pos.x, 0, pos.z);
      if (b.rot) bGroup.rotation.y = (b.rot * Math.PI) / 180;
      bGroup.userData = b;

      // Build model based on type
      if (b.type === 'guard') {
        const gModel = M.buildGuardExterior();
        addGroupEdges(gModel, 0x1e293b);
        bGroup.add(gModel);
      } else if (b.type === 'shop') {
        const sModel = M.buildShopExterior();
        addGroupEdges(sModel, 0x1e293b);
        bGroup.add(sModel);
      } else if (b.type === 'parking') {
        const isOutdoor = b.id === 'parking-flag' || !!b.openAir;
        const pResult = M.buildCarport(b.w, b.d, {
          seed: M.hash(b.id),
          openAir: isOutdoor,
          hasSign: b.id === 'garage-main',
          signTitle: '🚑 โรงจอดรถโรงพยาบาลและยานพาหนะ (พขร.)'
        });
        addGroupEdges(pResult.group, 0x334155);
        bGroup.add(pResult.group);
      } else if (b.type === 'sign') {
        const signModel = M.buildSign();
        addGroupEdges(signModel, 0x14532d);
        bGroup.add(signModel);
      } else if (b.type === 'flag') {
        const flagResult = M.buildFlagPlaza(b.w, b.d);
        addGroupEdges(flagResult.group, 0x475569);
        bGroup.add(flagResult.group);
        flagAnimationObj = flagResult.flag;
      } else if (b.type === 'tank') {
        const tankModel = M.buildTank(b.h || 7);
        addGroupEdges(tankModel, 0x334155);
        bGroup.add(tankModel);
      } else if (b.type === 'pavilion') {
        const pavModel = M.buildPavilion(b.w, b.d, b.h || 3);
        addGroupEdges(pavModel, 0x451a03);
        bGroup.add(pavModel);
      } else if (b.type === 'buddha') {
        const buddhaModel = M.buildBuddhaShrine(b.w, b.d, b.h || 4.8);
        addGroupEdges(buddhaModel, 0xb45309);
        bGroup.add(buddhaModel);
      } else if (b.type === 'garden-ipd') {
        const gardenModel = M.buildGardenIpd(b.w, b.d);
        addGroupEdges(gardenModel, 0x15803d);
        bGroup.add(gardenModel);
      } else if (b.type === 'garden-sign') {
        const parkModel = M.buildParkSign(b.w, b.d);
        addGroupEdges(parkModel, 0x15803d);
        bGroup.add(parkModel);
      } else if (b.type === 'median') {
        const medianModel = M.buildMedian(b.w, b.d);
        addGroupEdges(medianModel, 0x15803d);
        bGroup.add(medianModel);
      } else if (b.type === 'drivers') {
        const driversModel = M.buildDriversExterior(b.w, b.d);
        addGroupEdges(driversModel, 0x1e293b);
        bGroup.add(driversModel);
      } else if (b.type === 'pond') {
        // บ่อบำบัดน้ำเสีย (Wastewater Treatment Pond - 2 บ่อคู่ + เครื่องเติมอากาศ + ราวกั้น)
        const pw = b.w || 12.5, pd = b.d || 5.8, ph = 0.85;
        const wallMat = M.mat(0x94a3b8, { roughness: 0.7 });
        const pondFloor = M.box(bGroup, pw, 0.2, pd, M.mat(0x64748b), 0, 0.1, 0);
        addSharpEdges(pondFloor, 0x334155);
        // ขอบบ่อ 4 ด้าน + ผนังกั้นกลาง
        M.box(bGroup, pw, ph, 0.35, wallMat, 0, ph / 2, -pd / 2 + 0.175);
        M.box(bGroup, pw, ph, 0.35, wallMat, 0, ph / 2, pd / 2 - 0.175);
        M.box(bGroup, 0.35, ph, pd, wallMat, -pw / 2 + 0.175, ph / 2, 0);
        M.box(bGroup, 0.35, ph, pd, wallMat, pw / 2 - 0.175, ph / 2, 0);
        M.box(bGroup, 0.32, ph, pd - 0.4, wallMat, 0, ph / 2, 0);
        // ผิวน้ำในบ่อทั้ง 2 ช่อง
        const waterMat1 = M.mat(0x0284c7, { roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.85 });
        const waterMat2 = M.mat(0x0d9488, { roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.85 });
        M.box(bGroup, pw / 2 - 0.55, 0.08, pd - 0.7, waterMat1, -pw / 4, ph - 0.18, 0);
        M.box(bGroup, pw / 2 - 0.55, 0.08, pd - 0.7, waterMat2, pw / 4, ph - 0.18, 0);
        // เครื่องเติมอากาศ (Aerators) 2 จุดกลางบ่อ
        [-pw / 4, pw / 4].forEach(ax => {
          M.cyl(bGroup, 0.65, 0.65, 0.18, M.mat(0xfacc15), ax, ph - 0.08, 0, 14);
          M.cyl(bGroup, 0.22, 0.22, 0.45, M.mat(0x334155), ax, ph + 0.14, 0, 12);
        });
        // ราวกั้นความปลอดภัยสีเหลือง-เทาด้านบนขอบบ่อ
        M.box(bGroup, pw, 0.05, 0.05, M.mat(0xfacc15), 0, ph + 0.35, -pd / 2 + 0.175);
        M.box(bGroup, pw, 0.05, 0.05, M.mat(0xfacc15), 0, ph + 0.35, pd / 2 - 0.175);
      } else {
        // Standard Hospital Building with High-Definition Architectural Details & Sharp Dark Outlines
        const height = b.h || 6;
        const baseMat = M.mat(0xffffff, { roughness: 0.45 }); // Crisp bright white/ivory facade
        const roofMat = M.mat(b.roofColor || 0xd6d0c4, { roughness: 0.45 });
        const plinthMat = M.mat(0x475569, { roughness: 0.6 }); // Deep slate base for strong ground shadow contrast
        const windowMat = M.mat(0x0284c7, { roughness: 0.12, metalness: 0.75 }); // Reflective glass windows
        const edgeDark = 0x334155; // Strong dark architectural edge line

        // 1. Ground Contact Shadow Pad (Ambient Occlusion effect around building base)
        const shadowPadGeo = new THREE.PlaneGeometry(b.w + 1.2, b.d + 1.2);
        const shadowPadMat = new THREE.MeshBasicMaterial({
          color: 0x1e293b,
          transparent: true,
          opacity: 0.18,
          depthWrite: false
        });
        const shadowPad = new THREE.Mesh(shadowPadGeo, shadowPadMat);
        shadowPad.rotation.x = -Math.PI / 2;
        shadowPad.position.y = 0.03;
        bGroup.add(shadowPad);

        // 2. Dark Foundation Plinth (Contact with ground)
        const plinthH = 0.45;
        const plinth = M.box(bGroup, b.w + 0.25, plinthH, b.d + 0.25, plinthMat, 0, plinthH / 2, 0);
        addSharpEdges(plinth, 0x0f172a);

        // 3. Main Wall Body
        const wallMesh = M.box(bGroup, b.w, height, b.d, baseMat, 0, height / 2, 0);
        addSharpEdges(wallMesh, edgeDark);

        // 4. Architectural Window Bands (แถบกระจกหน้าต่างสะท้อนแสงพร้อมกรอบ)
        const numFloors = Math.max(1, Math.floor(height / 3.2));
        for (let f = 0; f < numFloors; f++) {
          const winY = 1.4 + f * 3.2;
          if (winY + 1.1 < height) {
            if (b.w > 4) {
              const wf = M.box(bGroup, b.w * 0.82, 0.95, 0.1, windowMat, 0, winY, b.d / 2 + 0.05);
              const wb = M.box(bGroup, b.w * 0.82, 0.95, 0.1, windowMat, 0, winY, -b.d / 2 - 0.05);
              addSharpEdges(wf, 0x0369a1);
              addSharpEdges(wb, 0x0369a1);
            }
            if (b.d > 5) {
              const wr = M.box(bGroup, 0.1, 0.95, b.d * 0.78, windowMat, b.w / 2 + 0.05, winY, 0);
              addSharpEdges(wr, 0x0369a1);
              if (!(b.id === 'opd' && f === 0)) {
                const wl = M.box(bGroup, 0.1, 0.95, b.d * 0.78, windowMat, -b.w / 2 - 0.05, winY, 0);
                addSharpEdges(wl, 0x0369a1);
              }
            }
          }
        }

        // Additional Building Wings / Extensions
        let frontZ = b.d / 2;
        if (b.parts && b.parts.length > 0) {
          const theta = ((b.rot || 0) * Math.PI) / 180;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          b.parts.forEach(p => {
            const pPos = toWorld(p.px, p.py);
            const dx = pPos.x - pos.x;
            const dz = pPos.z - pos.z;
            const relX = dx * cosT - dz * sinT;
            const relZ = dx * sinT + dz * cosT;
            const pH = p.h || height * 0.8;
            const pPlinth = M.box(bGroup, p.w + 0.2, plinthH, p.d + 0.2, plinthMat, relX, plinthH / 2, relZ);
            addSharpEdges(pPlinth, 0x0f172a);
            const pMesh = M.box(bGroup, p.w, pH, p.d, baseMat, relX, pH / 2, relZ);
            addSharpEdges(pMesh, edgeDark);
            const pRoof = M.box(bGroup, p.w + 0.5, 0.4, p.d + 0.5, roofMat, relX, pH + 0.2, relZ);
            addSharpEdges(pRoof, 0x1e293b);
            if (Math.abs(relX) < b.w * 0.35 && relZ + p.d / 2 > frontZ) {
              frontZ = relZ + p.d / 2;
            }
          });
        }

        // 5. Ground Entrance Canopy / Doorway (Faces front of building; for rot:90 faces Right)
        if (b.id === 'er') {
          // =========================================================================
          // 1) โซนสีส้ม (ฝั่งซ้าย x = -16.0 .. +2.0): ส่วนหน้าอาคาร "โรงพยาบาลโคกศรีสุพรรณ" ตามรูปที่ 2
          //    หลังคาลาดกระเบื้องสีน้ำตาล + โลโก้และตัวอักษร "โรงพยาบาลโคกศรีสุพรรณ" สีเขียวขอบขาว
          //    พร้อมระเบียงทางเดิน เสา ราวกั้น และป้าย "ห้ามจอด ตลอดแนว"
          // =========================================================================
          const facadeGroup = new THREE.Group();
          const fW = 17.8;
          const fCx = -7.0; // x = -15.9 .. +1.9
          const fD = 3.2;

          // พื้นระเบียงทางเดินยกระดับหน้าอาคาร
          const terraceMat = M.mat(0x9c8270, { roughness: 0.7 });
          const terrace = M.box(facadeGroup, fW, 0.52, fD, terraceMat, fCx, 0.26, frontZ + fD / 2);
          addSharpEdges(terrace, 0x475569);

          // ราวกั้นระเบียงสเตนเลส
          M.box(facadeGroup, fW - 0.6, 0.06, 0.06, M.mat(0x64748b), fCx, 1.15, frontZ + fD - 0.15);
          M.box(facadeGroup, fW - 0.6, 0.04, 0.04, M.mat(0x94a3b8), fCx, 0.85, frontZ + fD - 0.15);

          // เสาโครงสร้างหน้าอาคาร 5 ต้น
          const colMat = M.mat(0xe2e8f0, { roughness: 0.4 });
          for (let ci = 0; ci < 5; ci++) {
            const cx = fCx - fW / 2 + 0.6 + ci * ((fW - 1.2) / 4);
            const col = M.box(facadeGroup, 0.34, 3.8, 0.34, colMat, cx, 1.9 + 0.52, frontZ + fD - 0.22);
            addSharpEdges(col, 0x475569);
          }

          // หลังคาลาดกระเบื้องสีน้ำตาลคลุมระเบียง (Sloped Brown Tile Roof)
          const roofTileMat = M.mat(0x8d5b4c, { roughness: 0.65 });
          const slopedRoof = M.box(facadeGroup, fW + 0.4, 0.28, fD + 0.9, roofTileMat, fCx, 4.75, frontZ + (fD + 0.5) / 2);
          slopedRoof.rotation.x = 0.26; // ลาดลงมาด้านหน้าเหมือนในรูปจริง
          addSharpEdges(slopedRoof, 0x4a2c23);

          // เชิงชายสีครีม-ขาวด้านหน้าหลังคา
          const fascia = M.box(facadeGroup, fW + 0.45, 0.24, 0.12, M.mat(0xf1f5f9), fCx, 4.25, frontZ + fD + 0.42);
          addSharpEdges(fascia, 0x64748b);

          // ป้ายโลโก้ + ตัวอักษร "โรงพยาบาลโคกศรีสุพรรณ" สีเขียวเข้มขอบขาว บนชายคาหลังคา
          const hospSignTex = M.canvasTexture(1536, 256, (ctx, cw, ch) => {
            ctx.clearRect(0, 0, cw, ch);

            // โลโก้โรงพยาบาลด้านซ้าย
            const lx = 155, ly = ch / 2;
            ctx.fillStyle = '#e2e8f0';
            ctx.beginPath();
            ctx.moveTo(lx - 45, ly + 55);
            ctx.bezierCurveTo(lx - 50, ly - 35, lx + 15, ly - 45, lx + 25, ly - 30);
            ctx.bezierCurveTo(lx - 10, ly + 10, lx - 15, ly + 35, lx - 45, ly + 55);
            ctx.fill();

            ctx.fillStyle = '#0f766e';
            ctx.beginPath();
            ctx.moveTo(lx - 8, ly + 55);
            ctx.bezierCurveTo(lx + 48, ly + 40, lx + 62, ly - 20, lx + 20, ly - 40);
            ctx.bezierCurveTo(lx + 8, ly + 10, lx + 4, ly + 35, lx - 8, ly + 55);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(lx + 20, ly - 20, 12, 34);
            ctx.fillRect(lx + 9, ly - 9, 34, 12);

            // ตัวอักษร 3D สีเขียวเข้มขอบขาว: โรงพยาบาลโคกศรีสุพรรณ
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.font = "bold 96px 'Prompt', 'Kanit', 'Sarabun', sans-serif";
            const txt = 'โรงพยาบาลโคกศรีสุพรรณ';
            ctx.lineWidth = 10;
            ctx.strokeStyle = '#ffffff';
            ctx.strokeText(txt, 240, ch / 2 + 4);
            ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
            ctx.shadowBlur = 8;
            ctx.shadowOffsetY = 4;
            ctx.fillStyle = '#0f5132';
            ctx.fillText(txt, 240, ch / 2 + 4);
          });
          const hospSignMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(13.5, 2.2),
            new THREE.MeshBasicMaterial({ map: hospSignTex, transparent: true, side: THREE.DoubleSide })
          );
          hospSignMesh.position.set(fCx, 5.15, frontZ + fD + 0.12);
          facadeGroup.add(hospSignMesh);

          // ป้ายแดงเล็ก "ห้ามจอด ตลอดแนว" ฝั่งขวาของระเบียง (ติดทางเข้าโถงรถ ER)
          const noParkTex = M.canvasTexture(256, 160, (ctx, cw, ch) => {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(0, 0, cw, ch);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 8;
            ctx.strokeRect(4, 4, cw - 8, ch - 8);
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 42px Prompt, sans-serif';
            ctx.fillText('ห้ามจอด', cw / 2, ch / 2 - 22);
            ctx.font = 'bold 34px Prompt, sans-serif';
            ctx.fillText('ตลอดแนว', cw / 2, ch / 2 + 28);
          });
          const noParkSign = M.box(
            facadeGroup, 1.35, 0.85, 0.08,
            new THREE.MeshStandardMaterial({ map: noParkTex, roughness: 0.4 }),
            fCx + fW / 2 - 1.1, 1.35, frontZ + fD + 0.04
          );
          addSharpEdges(noParkSign, 0x7f1d1d);

          bGroup.add(facadeGroup);

          // =========================================================================
          // 2) โซนกรอบสีเหลือง (ฝั่งขวา x = +2.6 .. +14.4): ย่อโถงจอดรถฉุกเฉิน ER ให้พอดีในกรอบ
          // =========================================================================
          const erRampGroup = new THREE.Group();
          erRampGroup.position.x = 8.5; // เลื่อนมาอยู่ฝั่งขวาในกรอบสีเหลือง (หน้าเสาธง/ลานจอด)
          const rW = 8.2;    // ย่อแท่นเทียบรถให้พอดีกรอบ (8.2 ม.)
          const rD = 5.6;    // ยื่นออกมาจากหน้าตึก 5.6 ม.
          const rH = 0.52;
          const rampZ = frontZ + rD / 2;
          const slopeW = 2.4; // ทางลาดขึ้น-ลงฝั่งละ 2.4 ม.

          const driveMat = M.mat(0x334155, { roughness: 0.85 });
          const curbMat = M.mat(0xfacc15, { roughness: 0.5 });

          // 1. แท่นจอดเทียบรถฉุกเฉิน
          const platMesh = M.box(erRampGroup, rW, rH, rD, driveMat, 0, rH / 2, rampZ);
          addSharpEdges(platMesh, 0x0f172a);
          const curbSouth = M.box(erRampGroup, rW, 0.22, 0.28, curbMat, 0, rH + 0.11, rampZ + rD / 2 - 0.14);
          addSharpEdges(curbSouth, 0xb45309);

          // 2. ทางลาดขึ้นฝั่งทิศตะวันตก
          const z0 = rampZ - rD / 2, z1 = rampZ + rD / 2;
          const wSlopeGeo = new THREE.BufferGeometry();
          const sX0 = -rW / 2, sX1 = -rW / 2 - slopeW;
          const wVerts = new Float32Array([
            sX1, 0, z0,   sX0, rH, z0,   sX0, rH, z1,
            sX1, 0, z0,   sX0, rH, z1,   sX1, 0, z1,
            sX1, 0, z1,   sX0, rH, z1,   sX0, 0, z1,
            sX1, 0, z0,   sX0, 0, z0,    sX0, rH, z0,
            sX1, 0, z0,   sX1, 0, z1,    sX0, 0, z1,
            sX1, 0, z0,   sX0, 0, z1,    sX0, 0, z0
          ]);
          wSlopeGeo.setAttribute('position', new THREE.BufferAttribute(wVerts, 3));
          wSlopeGeo.computeVertexNormals();
          const wSlopeMesh = new THREE.Mesh(wSlopeGeo, driveMat);
          wSlopeMesh.castShadow = true; wSlopeMesh.receiveShadow = true;
          erRampGroup.add(wSlopeMesh);
          addSharpEdges(wSlopeMesh, 0x0f172a);

          // 3. ทางลาดลงฝั่งทิศตะวันออก
          const eSlopeGeo = new THREE.BufferGeometry();
          const eX0 = rW / 2, eX1 = rW / 2 + slopeW;
          const eVerts = new Float32Array([
            eX0, rH, z0,   eX1, 0, z0,   eX1, 0, z1,
            eX0, rH, z0,   eX1, 0, z1,   eX0, rH, z1,
            eX0, 0, z1,    eX0, rH, z1,  eX1, 0, z1,
            eX0, rH, z0,   eX0, 0, z0,   eX1, 0, z0,
            eX0, 0, z0,    eX0, 0, z1,   eX1, 0, z1,
            eX0, 0, z0,    eX1, 0, z1,   eX1, 0, z0
          ]);
          eSlopeGeo.setAttribute('position', new THREE.BufferAttribute(eVerts, 3));
          eSlopeGeo.computeVertexNormals();
          const eSlopeMesh = new THREE.Mesh(eSlopeGeo, driveMat);
          eSlopeMesh.castShadow = true; eSlopeMesh.receiveShadow = true;
          erRampGroup.add(eSlopeMesh);
          addSharpEdges(eSlopeMesh, 0x0f172a);

          // 4. หลังคาคลุมทางรถขึ้นขนาดกะทัดรัด (ครอบคลุม 11.8 ม. ในกรอบสีเหลือง)
          const canopyW = rW + slopeW * 1.5; // 11.8 ม.
          const canopyD = rD + 0.6;          // 6.2 ม.
          const canopyH = 4.4;
          const canopyY = rH + canopyH;
          const canopyMat = M.mat(0xffffff, { roughness: 0.45 });
          const cRoofMesh = M.box(erRampGroup, canopyW, 0.46, canopyD, canopyMat, 0, canopyY, rampZ);
          addSharpEdges(cRoofMesh, 0x1e293b);

          // ขอบบัวสีแดงฉุกเฉินรอบหลังคา
          const trimRed = M.mat(0xdc2626, { roughness: 0.35 });
          const fTrim = M.box(erRampGroup, canopyW + 0.12, 0.56, 0.12, trimRed, 0, canopyY, rampZ + canopyD / 2 + 0.06);
          const lTrim = M.box(erRampGroup, 0.12, 0.56, canopyD + 0.12, trimRed, -canopyW / 2 - 0.06, canopyY, rampZ);
          const rTrim = M.box(erRampGroup, 0.12, 0.56, canopyD + 0.12, trimRed, canopyW / 2 + 0.06, canopyY, rampZ);
          [fTrim, lTrim, rTrim].forEach(m => addSharpEdges(m, 0x7f1d1d));

          // ป้ายไฟหน้าหลังคา: "🚑 EMERGENCY • อุบัติเหตุ-ฉุกเฉิน" (ปรับขนาดให้พอดีกับหลังคา)
          const erSignTex = M.canvasTexture(1024, 160, (ctx, cw, ch) => {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(0, 0, cw, ch);
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 10;
            ctx.strokeRect(6, 6, cw - 12, ch - 12);
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'center';
            ctx.font = 'bold 62px Prompt, Tahoma, sans-serif';
            ctx.fillText('🚑 EMERGENCY • อุบัติเหตุ-ฉุกเฉิน', cw / 2, ch / 2);
          });
          const erSignBox = M.box(erRampGroup, 8.2, 0.85, 0.08, new THREE.MeshStandardMaterial({ map: erSignTex, roughness: 0.4 }), 0, canopyY + 0.55, rampZ + canopyD / 2 + 0.08);
          addSharpEdges(erSignBox, 0x7f1d1d);

          // 5. เสาเหล็กกล่องค้ำยันโครงสร้างหลังคา (3 ต้นพอดีกับขนาดใหม่)
          const pillarMat = M.mat(0x334155, { metalness: 0.6, roughness: 0.25 });
          [-canopyW / 2 + 0.9, 0, canopyW / 2 - 0.9].forEach(px => {
            const pillar = M.box(erRampGroup, 0.38, canopyY, 0.38, pillarMat, px, canopyY / 2, rampZ + canopyD / 2 - 0.32);
            addSharpEdges(pillar, 0x0f172a);
            const pBase = M.box(erRampGroup, 0.58, 0.34, 0.58, curbMat, px, 0.17, rampZ + canopyD / 2 - 0.32);
            addSharpEdges(pBase, 0xb45309);
          });

          // 6. ประตูเลื่อนอัตโนมัติฉุกเฉินบานคู่
          const erDoorGlass = M.mat(0x0284c7, { roughness: 0.1, metalness: 0.8 });
          const erDoor = M.box(erRampGroup, 4.0, 2.4, 0.1, erDoorGlass, 0, rH + 1.2, frontZ + 0.06);
          addSharpEdges(erDoor, 0x0f172a);
          const crossV = M.box(erRampGroup, 0.35, 1.05, 0.06, M.mat(0xdc2626), 0, rH + 3.0, frontZ + 0.08);
          const crossH = M.box(erRampGroup, 1.05, 0.35, 0.06, M.mat(0xdc2626), 0, rH + 3.0, frontZ + 0.08);
          addSharpEdges(crossV, 0x7f1d1d);
          addSharpEdges(crossH, 0x7f1d1d);

          // 7. รถพยาบาลฉุกเฉินจอดเทียบอยู่บนทางลาดใต้หลังคา
          const ambulance = M.makeCar(0xffffff, 'van');
          ambulance.position.set(-0.6, rH + 0.02, rampZ);
          ambulance.rotation.y = Math.PI / 2;
          erRampGroup.add(ambulance);

          bGroup.add(erRampGroup);
        } else if (b.id === 'opd') {
          // =========================================================================
          // ทางรถขึ้นหน้าตึก OPD แบบมีหลังคาคลุม (Covered Drive-up Ramp & Porte-Cochère for OPD)
          // ตำแหน่ง: หันหน้าออกมาทางตึก ER (ฝั่งทิศตะวันตก West Facade) ตามที่ผู้ใช้สั่งการ
          // =========================================================================
          const opdRampGroup = new THREE.Group();
          const rDepth = 5.8;  // ยื่นออกมาจากผนังฝั่ง ER 5.8 ม. เป็นแท่นเทียบรถ
          const rLength = 13.5; // ความยาวแท่นเทียบรถ 13.5 ม.
          const rH = 0.52;     // ยกระดับ 0.52 ม. เสมอระดับพื้นตึกผู้ป่วยนอก สะดวกต่อรถเข็นและคนไข้
          const rampCenterZ = 10.0; // กึ่งกลางแนวแท่นเทียบรถฝั่งทางเชื่อมไปทางทิศใต้
          const rampX = -b.w / 2 - rDepth / 2; // -10.0 - 2.9 = -12.9 (ยื่นออกไปทาง ER)
          const slopeLen = 3.8; // ความยาวทางลาดขึ้น-ลง 3.8 ม.

          const driveMat = M.mat(0x334155, { roughness: 0.85 }); // ผิวทางวิ่งแอสฟัลต์/คอนกรีตเรียบ
          const curbMat = M.mat(0x0284c7, { roughness: 0.45 });  // ขอบกันทางลาดสีฟ้าคลินิก Medical Blue

          // 1. แท่นจอดเทียบรถตรงกลาง (Raised Platform Facing ER)
          const platMesh = M.box(opdRampGroup, rDepth, rH, rLength, driveMat, rampX, rH / 2, rampCenterZ);
          addSharpEdges(platMesh, 0x0f172a);

          // ขอบกันตกสีฟ้าด้านหน้า (Outer Safety Curb facing ER)
          const curbWest = M.box(opdRampGroup, 0.26, 0.24, rLength, curbMat, -b.w / 2 - rDepth + 0.13, rH + 0.12, rampCenterZ);
          addSharpEdges(curbWest, 0x0369a1);

          // ทางม้าลายคนเดินข้ามบนแท่นเทียบรถ (Zebra Crosswalk into Main Doors)
          for (let zx = rampCenterZ - 2.2; zx <= rampCenterZ + 2.2; zx += 1.1) {
            const zebra = M.box(opdRampGroup, rDepth * 0.72, 0.02, 0.55, M.mat(0xffffff, { roughness: 0.4 }), rampX, rH + 0.01, zx);
            addSharpEdges(zebra, 0x94a3b8);
          }

          // 2. ทางลาดขึ้นฝั่งทิศใต้ (South Approach Slope - รับรถที่เลี้ยวมาจากถนนหลักและหน้า ER)
          const x0 = -b.w / 2, x1 = -b.w / 2 - rDepth;
          const sZ0 = rampCenterZ + rLength / 2;
          const sZ1 = sZ0 + slopeLen;
          const sSlopeGeo = new THREE.BufferGeometry();
          const sVerts = new Float32Array([
            // Top slope quad (2 triangles)
            x0, rH, sZ0,   x1, rH, sZ0,   x1, 0, sZ1,
            x0, rH, sZ0,   x1, 0, sZ1,    x0, 0, sZ1,
            // Outer side (facing ER at x1)
            x1, 0, sZ0,    x1, rH, sZ0,   x1, 0, sZ1,
            // Inner side (at building wall x0)
            x0, 0, sZ0,    x0, 0, sZ1,    x0, rH, sZ0,
            // Bottom base quad
            x0, 0, sZ0,    x1, 0, sZ0,    x1, 0, sZ1,
            x0, 0, sZ0,    x1, 0, sZ1,    x0, 0, sZ1
          ]);
          sSlopeGeo.setAttribute('position', new THREE.BufferAttribute(sVerts, 3));
          sSlopeGeo.computeVertexNormals();
          const sSlopeMesh = new THREE.Mesh(sSlopeGeo, driveMat);
          sSlopeMesh.castShadow = true;
          sSlopeMesh.receiveShadow = true;
          opdRampGroup.add(sSlopeMesh);
          addSharpEdges(sSlopeMesh, 0x0f172a);

          // 3. ทางลาดลงฝั่งทิศเหนือ (North Exit Slope - ทางวิ่งออกไปสู่ฝั่งทางเชื่อม)
          const nZ0 = rampCenterZ - rLength / 2;
          const nZ1 = nZ0 - slopeLen;
          const nSlopeGeo = new THREE.BufferGeometry();
          const nVerts = new Float32Array([
            // Top slope quad
            x0, rH, nZ0,   x0, 0, nZ1,    x1, rH, nZ0,
            x1, rH, nZ0,   x0, 0, nZ1,    x1, 0, nZ1,
            // Outer side (facing ER at x1)
            x1, 0, nZ0,    x1, 0, nZ1,    x1, rH, nZ0,
            // Inner side (at building wall x0)
            x0, 0, nZ0,    x0, rH, nZ0,   x0, 0, nZ1,
            // Bottom base quad
            x0, 0, nZ0,    x1, 0, nZ1,    x1, 0, nZ0,
            x0, 0, nZ0,    x0, 0, nZ1,    x1, 0, nZ1
          ]);
          nSlopeGeo.setAttribute('position', new THREE.BufferAttribute(nVerts, 3));
          nSlopeGeo.computeVertexNormals();
          const nSlopeMesh = new THREE.Mesh(nSlopeGeo, driveMat);
          nSlopeMesh.castShadow = true;
          nSlopeMesh.receiveShadow = true;
          opdRampGroup.add(nSlopeMesh);
          addSharpEdges(nSlopeMesh, 0x0f172a);

          // 4. โครงหลังคาคลุมทางรถขึ้นขนาดใหญ่ (Grand OPD Porte-Cochère Canopy Facing ER)
          const canopyDepth = rDepth + 1.2;  // ยื่นคลุมออกไปทาง ER (~7.0 ม.)
          const canopyLength = rLength + slopeLen * 2; // คลุมยาวตลอดแนวแท่นและทางลาด (~21.1 ม.)
          const canopyX = -b.w / 2 - canopyDepth / 2;  // กึ่งกลางแนวหลังคา
          const canopyZ = rampCenterZ;
          const canopyH = 4.8;               // ความสูงโปร่ง 4.8 ม. รองรับรถตู้/รถพยาบาล/รถรับส่ง
          const canopyY = rH + canopyH;
          const canopyMat = M.mat(0xffffff, { roughness: 0.45 });
          const cRoofMesh = M.box(opdRampGroup, canopyDepth, 0.52, canopyLength, canopyMat, canopyX, canopyY, canopyZ);
          addSharpEdges(cRoofMesh, 0x1e293b);

          // ขอบบัวสีน้ำเงินแพทย์รอบหลังคา (Deep Medical Blue Fascia Trim)
          const trimBlue = M.mat(0x0284c7, { roughness: 0.35 });
          const wTrim = M.box(opdRampGroup, 0.14, 0.65, canopyLength + 0.14, trimBlue, canopyX - canopyDepth / 2 - 0.07, canopyY, canopyZ);
          const sTrim = M.box(opdRampGroup, canopyDepth + 0.14, 0.65, 0.14, trimBlue, canopyX, canopyY, canopyZ + canopyLength / 2 + 0.07);
          const nTrim = M.box(opdRampGroup, canopyDepth + 0.14, 0.65, 0.14, trimBlue, canopyX, canopyY, canopyZ - canopyLength / 2 - 0.07);
          [wTrim, sTrim, nTrim].forEach(m => addSharpEdges(m, 0x0369a1));

          // แถบไฟเพดาน LED ใต้หลังคาคลุม (Under-Canopy Lighting Panels)
          const ledMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
          [-canopyLength * 0.28, 0, canopyLength * 0.28].forEach(lz => {
            const ledStrip = M.box(opdRampGroup, canopyDepth * 0.6, 0.04, 3.2, ledMat, canopyX, canopyY - 0.28, canopyZ + lz);
            addSharpEdges(ledStrip, 0xfef08a);
          });

          // ป้ายไฟหน้าหลังคา (หันหน้าออกไปทาง ER): "🏥 อาคารผู้ป่วยนอก • OPD & SERVICES"
          const opdSignTex = M.canvasTexture(1024, 160, (ctx, cw, ch) => {
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(0, 0, cw, ch);
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 10;
            ctx.strokeRect(6, 6, cw - 12, ch - 12);
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'center';
            ctx.font = 'bold 54px Prompt, Tahoma, sans-serif';
            ctx.fillText('🏥 อาคารผู้ป่วยนอก • OPD & SERVICES', cw / 2, ch / 2);
          });
          const opdSignBox = M.box(opdRampGroup, 0.08, 1.05, 14.0, new THREE.MeshStandardMaterial({ map: opdSignTex, roughness: 0.4 }), canopyX - canopyDepth / 2 - 0.1, canopyY + 0.72, canopyZ);
          addSharpEdges(opdSignBox, 0x0369a1);

          // ป้ายไฟด้านข้างฝั่งใต้รับรถจากถนนหลัก: "⬅ ทางเข้า OPD"
          const approachSignTex = M.canvasTexture(512, 160, (ctx, cw, ch) => {
            ctx.fillStyle = '#0369a1';
            ctx.fillRect(0, 0, cw, ch);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 8;
            ctx.strokeRect(6, 6, cw - 12, ch - 12);
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'center';
            ctx.font = 'bold 44px Prompt, Tahoma, sans-serif';
            ctx.fillText('⬅ ทางเข้า OPD', cw / 2, ch / 2);
          });
          const sSignBox = M.box(opdRampGroup, 4.5, 0.95, 0.08, new THREE.MeshStandardMaterial({ map: approachSignTex, roughness: 0.4 }), canopyX, canopyY + 0.65, canopyZ + canopyLength / 2 + 0.09);
          addSharpEdges(sSignBox, 0x0369a1);

          // 5. เสาเหล็กกล่องค้ำยันโครงสร้างหลังคา (Structural Support Columns facing ER)
          const pillarMat = M.mat(0x334155, { metalness: 0.6, roughness: 0.25 });
          const colX = canopyX - canopyDepth / 2 + 0.38;
          const colZs = [canopyZ - canopyLength / 2 + 1.4, canopyZ - canopyLength * 0.18, canopyZ + canopyLength * 0.18, canopyZ + canopyLength / 2 - 1.4];
          colZs.forEach(cz => {
            const pillar = M.box(opdRampGroup, 0.45, canopyY, 0.45, pillarMat, colX, canopyY / 2, cz);
            addSharpEdges(pillar, 0x0f172a);
            const pBase = M.box(opdRampGroup, 0.72, 0.42, 0.72, curbMat, colX, 0.21, cz);
            addSharpEdges(pBase, 0x0369a1);
          });

          // 6. ประตูเลื่อนอัตโนมัติกระจกทางเข้าหลัก (Grand Automatic Sliding Doors on West Wall)
          const opdDoorGlass = M.mat(0x0284c7, { roughness: 0.1, metalness: 0.8 });
          const opdDoor = M.box(opdRampGroup, 0.1, 2.7, 5.2, opdDoorGlass, -b.w / 2 + 0.06, rH + 1.35, rampCenterZ);
          addSharpEdges(opdDoor, 0x0f172a);
          // ป้ายเหนือประตูทางเข้า
          const doorHeader = M.box(opdRampGroup, 0.15, 0.45, 5.6, M.mat(0x0284c7), -b.w / 2 + 0.08, rH + 2.92, rampCenterZ);
          addSharpEdges(doorHeader, 0x0369a1);

          // 7. รถยนต์รับ-ส่งผู้ป่วยจอดเทียบอยู่บนทางลาดใต้หลังคา (Patient Drop-off Vehicle)
          const patientCar = M.makeCar(0x2563eb, 'sedan');
          patientCar.position.set(rampX, rH + 0.02, rampCenterZ - 1.2);
          patientCar.rotation.y = 0; // หันหน้าไปตามแนวทางวิ่งเข้าเทียบ
          opdRampGroup.add(patientCar);

          bGroup.add(opdRampGroup);
        } else {
          const doorW = Math.min(2.8, b.w * 0.4);
          const doorMesh = M.box(bGroup, doorW, 2.1, 0.08, M.mat(0x0369a1, { roughness: 0.1 }), 0, 1.05, frontZ + 0.05);
          addSharpEdges(doorMesh, 0x0f172a);
          const canopy = M.box(bGroup, doorW + 1.4, 0.25, 1.8, 0x475569, 0, 2.45, frontZ + 0.9);
          addSharpEdges(canopy, 0x0f172a);
        }

        // ป้ายเตือนหน้าประตูโรงไฟฟ้า (สำหรับอาคารโรงไฟฟ้า)
        if (b.id === 'power') {
          const warnBoard = M.box(bGroup, 1.65, 0.55, 0.08, M.mat(0xfacc15), 0, 2.85, frontZ + 0.95);
          addSharpEdges(warnBoard, 0xb91c1c);
          const warnStripe = M.box(bGroup, 1.55, 0.18, 0.09, M.mat(0xdc2626), 0, 3.0, frontZ + 0.96);
          addSharpEdges(warnStripe, 0x7f1d1d);
        }

        // 6. Roof Trim & Parapet
        const roofTrim = M.box(bGroup, b.w + 0.65, 0.5, b.d + 0.65, roofMat, 0, height + 0.25, 0);
        addSharpEdges(roofTrim, 0x1e293b);

        // Optional Arch Roof (e.g. โรงยิม)
        if (b.roof === 'arch') {
          const archGeo = new THREE.CylinderGeometry(b.w / 2, b.w / 2, b.d, 24, 1, false, 0, Math.PI);
          const archMesh = new THREE.Mesh(archGeo, M.mat(b.roofColor || 0x0284c7, { roughness: 0.4 }));
          archMesh.rotation.z = Math.PI / 2;
          archMesh.position.set(0, height + 0.25, 0);
          archMesh.castShadow = true;
          addSharpEdges(archMesh, 0x0f172a);
          bGroup.add(archMesh);
        }

        // Red Cross Symbol on ER
        if (b.redCross) {
          const crossGroup = new THREE.Group();
          crossGroup.position.set(-b.w / 2 - 0.12, height * 0.65, 0);
          crossGroup.rotation.y = -Math.PI / 2;
          const c1 = M.box(crossGroup, 0.85, 2.5, 0.08, M.mat(0xdc2626));
          const c2 = M.box(crossGroup, 2.5, 0.85, 0.08, M.mat(0xdc2626));
          addSharpEdges(c1, 0x7f1d1d);
          addSharpEdges(c2, 0x7f1d1d);
          bGroup.add(crossGroup);
        }
      }

      exteriorGroup.add(bGroup);
      buildingMeshes.set(b.id, bGroup);

      // Create 3D CSS2D Pin Marker for this building
      createPinMarker(b, pos);
    });

    // 4.5 Connecting Corridors between main hospital wings (ทางเชื่อมระหว่างตึก)
    const corrBaseMat = M.mat(0xffffff, { roughness: 0.45 });
    const corrRoofMat = M.mat(0xd6d0c4, { roughness: 0.4 });
    const corrPlinthMat = M.mat(0x475569, { roughness: 0.6 });
    const corrWinMat = M.mat(0x0284c7, { roughness: 0.12, metalness: 0.75 });
    const corrEdgeDark = 0x334155;

    (K.CORRIDORS || []).forEach(corr => {
      const pos = toWorld(corr.px, corr.py);
      const cGroup = new THREE.Group();
      cGroup.position.set(pos.x, 0, pos.z);

      const h = corr.h || 4.2;
      const plinthH = 0.45;

      // 1. Plinth Foundation
      const plinth = M.box(cGroup, corr.w + 0.15, plinthH, corr.d + 0.15, corrPlinthMat, 0, plinthH / 2, 0);
      addSharpEdges(plinth, 0x0f172a);

      // 2. Main Corridor Wall Body
      const cWall = M.box(cGroup, corr.w, h, corr.d, corrBaseMat, 0, h / 2, 0);
      addSharpEdges(cWall, corrEdgeDark);

      // 3. Architectural Glass Window Strips (North and South sides)
      const winFront = M.box(cGroup, corr.w * 0.9, 1.5, 0.1, corrWinMat, 0, 2.1, corr.d / 2 + 0.05);
      const winRear = M.box(cGroup, corr.w * 0.9, 1.5, 0.1, corrWinMat, 0, 2.1, -corr.d / 2 - 0.05);
      addSharpEdges(winFront, 0x0369a1);
      addSharpEdges(winRear, 0x0369a1);

      // Vertical mullions for wider spans (such as ER-OPD)
      if (corr.w > 3.2) {
        [-corr.w * 0.25, corr.w * 0.25].forEach(mx => {
          const mFront = M.box(cGroup, 0.08, 1.52, 0.12, corrPlinthMat, mx, 2.1, corr.d / 2 + 0.05);
          const mRear = M.box(cGroup, 0.08, 1.52, 0.12, corrPlinthMat, mx, 2.1, -corr.d / 2 - 0.05);
          addSharpEdges(mFront, 0x0f172a);
          addSharpEdges(mRear, 0x0f172a);
        });
      }

      // 4. Roof Trim & Parapet
      const cRoof = M.box(cGroup, corr.w + 0.4, 0.35, corr.d + 0.4, corrRoofMat, 0, h + 0.175, 0);
      addSharpEdges(cRoof, 0x1e293b);

      exteriorGroup.add(cGroup);
    });

    // 5. Fillers: Secondary unnamed buildings (All straight with sharp edges)
    K.FILLERS.forEach(f => {
      const pos = toWorld(f[0], f[1]);
      const w = f[2], d = f[3], h = f[4], rot = f[5] || 0;
      const fGroup = new THREE.Group();
      fGroup.position.set(pos.x, 0, pos.z);
      if (rot) fGroup.rotation.y = (rot * Math.PI) / 180;
      const fPlinth = M.box(fGroup, w + 0.15, 0.3, d + 0.15, 0x64748b, 0, 0.15, 0);
      const fWall = M.box(fGroup, w, h, d, 0xf8fafc, 0, h / 2, 0);
      const fRoof = M.box(fGroup, w + 0.35, 0.3, d + 0.35, 0xd6d0c4, 0, h + 0.15, 0);
      addSharpEdges(fPlinth, 0x1e293b);
      addSharpEdges(fWall, 0x334155);
      addSharpEdges(fRoof, 0x1e293b);
      exteriorGroup.add(fGroup);
    });

    // 6. External neighborhood context buildings (With sharp edges)
    K.CONTEXT.forEach(c => {
      const pos = toWorld(c[0], c[1]);
      const w = c[2], d = c[3], h = c[4];
      const cWall = M.box(exteriorGroup, w, h, d, 0xe5e0d8, pos.x, h / 2, pos.z);
      const cRoof = M.box(exteriorGroup, w + 0.25, 0.25, d + 0.25, 0xcbd5e1, pos.x, h + 0.125, pos.z);
      addSharpEdges(cWall, 0x64748b);
      addSharpEdges(cRoof, 0x475569);
    });

    // 7. Trees & Landscaping
    K.TREES.forEach((pt, i) => {
      const pos = toWorld(pt[0], pt[1]);
      const tree = M.tree(0.85 + (i % 3) * 0.2, i);
      tree.position.set(pos.x, 0, pos.z);
      exteriorGroup.add(tree);
    });
  }

  // --- Create 3D Pin Marker with CSS2D ---
  function createPinMarker(b, pos) {
    const cat = K.CATEGORIES[b.cat] || { color: '#2563eb' };
    const pinWrap = document.createElement('div');
    pinWrap.className = 'pin-wrap';
    pinWrap.style.setProperty('--c', cat.color);

    const pinEl = document.createElement('div');
    pinEl.className = 'pin';
    pinEl.innerHTML = `
      <div class="pin-name">${b.name}</div>
      <div class="pin-head"><span>${b.icon || '🏥'}</span></div>
    `;

    pinWrap.appendChild(pinEl);
    pinWrap.onclick = (e) => {
      e.stopPropagation();
      selectBuilding(b);
    };

    const pin2D = new THREE.CSS2DObject(pinWrap);
    const pinY = (b.h || 5) + 3.2;
    pin2D.position.set(pos.x, pinY, pos.z);

    exteriorGroup.add(pin2D);
    pinObjects.set(b.id, { obj: pin2D, el: pinEl });
  }

  // --- Raycasting for 3D Building Click ---
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  window.addEventListener('click', (e) => {
    if (e.target.closest('.panel, .pin-wrap, .int-label, button, input, textarea, select, .modal-backdrop')) return;

    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    // 0. ถ้าอยู่ในโหมดคลิกวางอุปกรณ์ 3D (Click-to-Place)
    if (window._kssPlacementHandleClick && window._kssPlacementHandleClick(raycaster)) {
      return;
    }

    if (state.mode === 'interior') {
      const intClickables = [];
      interiorGroup.traverse(child => {
        if (child.isMesh) intClickables.push(child);
      });
      if (window._kssCustomAssetGroup) {
        window._kssCustomAssetGroup.traverse(child => {
          if (child.isMesh) intClickables.push(child);
        });
      }
      const hits = raycaster.intersectObjects(intClickables);
      if (hits.length > 0) {
        let curr = hits[0].object;
        while (curr && !curr.userData?.pcInfo && !curr.userData?.serverId && !curr.userData?.customAsset) {
          curr = curr.parent;
        }
        if (curr && curr.userData?.customAsset && window._kssOpenCustomAssetModal) {
          window._kssOpenCustomAssetModal(curr.userData.customAsset);
          return;
        }
        if (curr && curr.userData?.serverId) {
          openServerModal(curr.userData.serverId);
          return;
        }
        if (curr && curr.userData?.pcInfo) {
          showPcModal(curr.userData.pcInfo);
          return;
        }
      }
      return;
    }

    if (state.mode !== 'exterior') return;

    // เช็คคลิกโดนอุปกรณ์ 3D ที่วางเพิ่มเติมภายนอกอาคาร
    if (window._kssCustomAssetGroup) {
      const caHits = raycaster.intersectObjects(window._kssCustomAssetGroup.children, true);
      if (caHits.length > 0) {
        let curr = caHits[0].object;
        while (curr && !curr.userData?.customAsset) curr = curr.parent;
        if (curr && curr.userData?.customAsset && window._kssOpenCustomAssetModal) {
          window._kssOpenCustomAssetModal(curr.userData.customAsset);
          return;
        }
      }
    }

    const clickables = [];
    buildingMeshes.forEach(group => {
      group.traverse(child => {
        if (child.isMesh && !child.userData?.shared) clickables.push(child);
      });
    });

    const hits = raycaster.intersectObjects(clickables);
    if (hits.length > 0) {
      let curr = hits[0].object;
      while (curr && !curr.userData?.id) {
        curr = curr.parent;
      }
      if (curr && curr.userData?.id) {
        selectBuilding(curr.userData);
      }
    } else {
      closeInfo();
    }
  });

  // --- Computer Specification Modal ---
  let currentPcIp = '';
  let currentPcObject = null;

  function parseIpInfo(ipStr) {
    if (!ipStr) return { cleanIp: '-', extra: '', gateway: '-' };
    const match = String(ipStr).match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
    const cleanIp = match ? match[1] : String(ipStr).trim();

    let extra = '';
    const parenMatch = String(ipStr).match(/\(([^)]+)\)/);
    if (parenMatch) {
      extra = parenMatch[1].replace(/🟢|🔴|🟡|ออนไลน์ปกติ|ออนไลน์/g, '').trim();
    }

    let gateway = '-';
    if (cleanIp.startsWith('10.10.100.')) {
      gateway = '10.10.100.1 (MikroTik Core)';
      if (!extra) extra = 'VLAN 100 - Network Management';
    } else if (cleanIp.startsWith('10.10.20.')) {
      gateway = '10.10.20.1 (Core Gateway)';
      if (!extra) extra = 'VLAN 20 - บริการคลินิกเฉพาะทางและสุขภาพจิต';
    } else if (cleanIp.startsWith('10.10.40.')) {
      gateway = '10.10.40.1 (IPD & Maternity Gateway)';
      if (!extra) extra = 'VLAN 40 - แผนกผู้ป่วยใน สูติกรรม และห้องคลอด (LR)';
    } else if (cleanIp.startsWith('10.10.10.')) {
      gateway = '10.10.10.1 (Core Gateway)';
      if (!extra) extra = 'VLAN 10 - Server Subnet';
    } else if (cleanIp.startsWith('10.10.150.')) {
      gateway = '10.10.150.1 (Management Gateway)';
      if (!extra) extra = 'VLAN 150 - IPMI / Hardware Out-of-band';
    } else if (cleanIp.startsWith('192.168.10.')) {
      gateway = '192.168.10.1 (OPD Gateway)';
      if (!extra) extra = 'VLAN 10 - OPD & Clinic Network';
    } else if (cleanIp.startsWith('192.168.12.')) {
      gateway = '192.168.12.1 (Finance/Psych Gateway)';
      if (!extra) extra = 'VLAN 12 - Finance & Admin';
    } else if (cleanIp.startsWith('192.168.14.')) {
      gateway = '192.168.14.1 (Pharmacy Gateway)';
      if (!extra) extra = 'VLAN 14 - Pharmacy Network';
    } else if (cleanIp.startsWith('192.168.15.')) {
      gateway = '192.168.15.1 (Dental Gateway)';
      if (!extra) extra = 'VLAN 15 - Dental Network';
    } else if (cleanIp.startsWith('192.168.16.')) {
      gateway = '192.168.16.1 (ThaiMed/Maint Gateway)';
      if (!extra) extra = 'VLAN 16 - Thai Medicine';
    } else if (cleanIp.startsWith('192.168.18.')) {
      gateway = '192.168.18.1 (Kitchen Gateway)';
      if (!extra) extra = 'VLAN 18 - Kitchen & Nutrition';
    } else if (cleanIp.startsWith('192.168.30.')) {
      gateway = '192.168.30.1 (Physio Gateway)';
      if (!extra) extra = 'VLAN 30 - Physical Therapy';
    } else if (cleanIp.startsWith('192.168.40.')) {
      gateway = '192.168.40.1 (IPD Gateway)';
      if (!extra) extra = 'VLAN 40 - Inpatient Ward';
    } else if (cleanIp.startsWith('192.168.50.')) {
      gateway = '192.168.50.1 (Meeting Hall Gateway)';
      if (!extra) extra = 'VLAN 50 - Conference & Hall';
    } else if (cleanIp.startsWith('192.168.90.')) {
      gateway = '192.168.90.1 (Power/SCADA Gateway)';
      if (!extra) extra = 'VLAN 90 - SCADA & Power Monitoring';
    } else {
      gateway = '192.168.1.1';
      if (!extra) extra = 'VLAN เครือข่ายโรงพยาบาล';
    }

    return { cleanIp, extra, gateway };
  }

  function showPcModal(pc) {
    if (!pc) return;
    currentPcObject = pc;
    const modal = document.getElementById('pc-modal');
    if (!modal) return;

    // 1. General & Header Info
    document.getElementById('pc-name').innerText = pc.name || 'โต๊ะคอมพิวเตอร์';
    document.getElementById('pc-code').innerText = `รหัสครุภัณฑ์: ${pc.code || '-'}`;
    document.getElementById('pc-role').innerText = pc.role || '-';

    // 2. Dedicated IP & Remote Connection Box (Resolved with Live IP)
    const macRecord = (K.resolvePc ? K.resolvePc(pc) : null) ||
                      (pc.mac && K.getPcByMac ? K.getPcByMac(pc.mac) : null) || 
                      (pc.hostname && K.getPcByHostname ? K.getPcByHostname(pc.hostname) : null) ||
                      (pc.code && K.getPcByCode ? K.getPcByCode(pc.code) : null) ||
                      (pc.name && K.getPcByName ? K.getPcByName(pc.name) : null) ||
                      (pc.ip && K.getPcByIp ? K.getPcByIp(pc.ip) : null);

    const activeIp = macRecord?.currentIp || macRecord?.ip || pc.ip;
    const netInfo = parseIpInfo(activeIp);
    currentPcIp = netInfo.cleanIp;
    pc.ip = netInfo.cleanIp;
    const macVal = pc.mac || macRecord?.mac || '';

    const hostEl = document.getElementById('pc-hostname');
    const displayHostname = pc.hostname || macRecord?.hostname || '';
    if (hostEl) {
      if (displayHostname) {
        hostEl.innerText = displayHostname;
        hostEl.style.display = 'inline-block';
      } else {
        hostEl.style.display = 'none';
      }
    }

    const ipTextEl = document.getElementById('pc-ip-text');
    if (ipTextEl) ipTextEl.innerText = netInfo.cleanIp;

    const gwEl = document.getElementById('pc-gateway-text');
    if (gwEl) gwEl.innerText = (macRecord && macRecord.gateway) || netInfo.gateway;

    const vlanEl = document.getElementById('pc-vlan-text');
    if (vlanEl) vlanEl.innerText = (macRecord && macRecord.vlan) || pc.vlan || netInfo.extra || 'VLAN มาตรฐานโรงพยาบาล';

    const rdpSpan = document.getElementById('pc-rdp-cmd');
    if (rdpSpan) rdpSpan.innerText = `mstsc /v:${netInfo.cleanIp}`;

    const pingSpan = document.getElementById('pc-ping-cmd');
    if (pingSpan) pingSpan.innerText = `ping -t ${netInfo.cleanIp}`;

    // 2.0 MAC Address & Switch Port Mapping Info
    const macRow = document.getElementById('pc-mac-row');
    const macTextEl = document.getElementById('pc-mac-text');
    const switchBox = document.getElementById('pc-switch-box');

    if (macVal) {
      if (macRow) {
        macRow.style.display = 'flex';
        if (macTextEl) macTextEl.innerText = macVal;
      }
      if (switchBox) {
        switchBox.style.display = 'block';
        const sNameEl = document.getElementById('pc-switch-name');
        if (sNameEl) sNameEl.innerText = pc.switchName || macRecord?.switchName || 'Cisco SG250-26 (10.10.100.2)';
        const sPortEl = document.getElementById('pc-switch-port');
        if (sPortEl) sPortEl.innerText = pc.switchPort || macRecord?.switchPort || 'Port GE8 (VLAN 20)';
        const sOutletEl = document.getElementById('pc-switch-outlet');
        if (sOutletEl) sOutletEl.innerText = pc.wallOutlet || macRecord?.wallOutlet || 'OPD-ADM-02 (ห้องงานประกันสุขภาพ)';
      }
    } else {
      if (macRow) macRow.style.display = 'none';
      if (switchBox) switchBox.style.display = 'none';
    }

    // 2.1 Database Deadlock, Power & LAN Connection Status Check
    const deadlock = (K.getDeadlock ? K.getDeadlock(netInfo.cleanIp) || K.getDeadlock(pc.code) : null);
    const isLan = K.isLanConnected ? K.isLanConnected(pc) : true;
    const isOnline = K.isPcOnline ? K.isPcOnline(pc) : true;
    const dlBanner = document.getElementById('pc-deadlock-banner');
    const remoteStatusEl = document.getElementById('pc-remote-status');
    const toggleDlBtn = document.getElementById('pc-toggle-deadlock-btn');
    const powerChip = document.getElementById('pc-power-chip');
    const togglePowerBtn = document.getElementById('pc-toggle-power-btn');
    const lanLinkBadge = document.getElementById('pc-lan-link-badge');
    const toggleLanBtn = document.getElementById('pc-toggle-lan-btn');

    if (lanLinkBadge) {
      if (isLan) {
        lanLinkBadge.className = 'lan-link-pill online';
        lanLinkBadge.innerText = '🟢 Link Up (1 Gbps)';
      } else {
        lanLinkBadge.className = 'lan-link-pill offline';
        lanLinkBadge.innerText = '🔴 Link Down (ไม่ได้ต่อ LAN)';
      }
    }

    if (toggleLanBtn) {
      toggleLanBtn.innerText = isLan ? '🔌 ถอดสาย LAN (Link Down)' : '🔌 เสียบสาย LAN (Link Up)';
      toggleLanBtn.className = isLan ? 'pc-lan-toggle-btn btn-lan-unplug' : 'pc-lan-toggle-btn btn-lan-plug';
      toggleLanBtn.onclick = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (K.toggleLanConnection) {
          const newState = K.toggleLanConnection(pc);
          showToast((newState ? '🔌 เสียบสาย LAN สำเร็จ (Link Up 🟢) ' : '🔌 ถอดสาย LAN ออกแล้ว (Link Down 🔴) ') + (pc.name || pc.code));
          showPcModal(pc);
        }
      };
    }

    if (powerChip) {
      if (deadlock) {
        powerChip.className = 'chip status-deadlock';
        powerChip.innerText = '⚠️ ติดล็อค DB';
      } else if (!isLan) {
        powerChip.className = 'chip status-offline';
        powerChip.innerText = '🔴 ไม่ได้ต่อ LAN';
      } else if (isOnline) {
        powerChip.className = 'chip status-online';
        powerChip.innerText = '🟢 เปิดใช้งาน';
      } else {
        powerChip.className = 'chip status-offline';
        powerChip.innerText = '🔴 ไม่ได้เปิดใช้งาน';
      }
    }

    if (togglePowerBtn) {
      togglePowerBtn.innerText = isOnline ? '🔴 ปิดเครื่องนี้ (Set Offline)' : '🟢 เปิดเครื่องนี้ (Set Online)';
      togglePowerBtn.className = isOnline ? 'pc-power-toggle-btn pc-btn-toggle-off' : 'pc-power-toggle-btn pc-btn-toggle-on';
      togglePowerBtn.onclick = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (K.togglePcPower) {
          const newState = K.togglePcPower(pc);
          showToast((newState ? '🟢 เปิดเครื่อง ' : '🔴 ปิดเครื่อง ') + (pc.name || pc.code) + ' สำเร็จ');
          showPcModal(pc);
        }
      };
    }

    if (deadlock) {
      if (dlBanner) {
        dlBanner.classList.remove('hidden');
        const dlServer = document.getElementById('dl-server');
        if (dlServer) dlServer.innerText = deadlock.dbServer || '10.10.10.251:3306 (MariaDB Primary Master)';
        const dlTable = document.getElementById('dl-table');
        if (dlTable) dlTable.innerText = deadlock.table || 'ovst, vn_stat';
        const dlThread = document.getElementById('dl-thread');
        if (dlThread) dlThread.innerText = '#' + (deadlock.threadId || '84920');
        const dlDuration = document.getElementById('dl-duration');
        if (dlDuration) dlDuration.innerText = deadlock.lockTime || (deadlock.lockSeconds ? `${deadlock.lockSeconds} วินาที` : 'ค้างอยู่');
        const dlBlocking = document.getElementById('dl-blocking');
        if (dlBlocking) dlBlocking.innerText = `${deadlock.blockingIp || '-'} (${deadlock.blockingPc || 'เครื่องลูกข่ายอื่น'})`;
        const dlQuery = document.getElementById('dl-query-sql');
        if (dlQuery) dlQuery.innerText = deadlock.waitingQuery || "UPDATE ovst SET oq_status = '2' WHERE vn = '671026084922';";
        const dlKill = document.getElementById('dl-kill-cmd');
        if (dlKill) dlKill.innerText = `KILL ${deadlock.threadId || '84920'};`;
      }
      if (remoteStatusEl) {
        remoteStatusEl.innerText = '⚠️ DEADLOCK (ติดล็อค DB)';
        remoteStatusEl.className = 'pc-remote-badge status-deadlock';
      }
      if (toggleDlBtn) {
        toggleDlBtn.innerText = '✅ ปลดล็อค Deadlock เครื่องนี้';
      }
    } else {
      if (dlBanner) dlBanner.classList.add('hidden');
      if (remoteStatusEl) {
        if (!isLan) {
          remoteStatusEl.className = 'pc-remote-badge status-offline';
          remoteStatusEl.innerText = '🔴 สัญญาณขาดหาย (ไม่ได้เชื่อมต่อสาย LAN)';
        } else if (isOnline) {
          remoteStatusEl.className = 'pc-remote-badge status-online';
          remoteStatusEl.innerText = '🟢 เปิดใช้งาน (พร้อมรับรีโมท)';
        } else {
          remoteStatusEl.className = 'pc-remote-badge status-offline';
          remoteStatusEl.innerText = '🔴 ไม่ได้เปิดใช้งาน (ปิดเครื่อง)';
        }
      }
      if (toggleDlBtn) {
        toggleDlBtn.innerText = '⚠️ จำลอง Deadlock เครื่องนี้';
      }
    }

    const copyBtnText = document.getElementById('pc-copy-btn-text');
    if (copyBtnText) copyBtnText.innerText = 'คัดลอก IP';
    const copyBtn = document.getElementById('pc-copy-ip-btn');
    if (copyBtn) copyBtn.classList.remove('copied');

    // 3. Hardware Specifications Grid
    document.getElementById('pc-specs').innerHTML = `
      <div><small>CPU / ประมวลผล</small><strong>${pc.cpu || 'Intel Core i5-12400 (6C/12T)'}</strong></div>
      <div><small>RAM / หน่วยความจำ</small><strong>${pc.ram || '16 GB DDR4 3200MHz'}</strong></div>
      <div><small>Storage / ความจุ</small><strong>${pc.storage || '512 GB NVMe M.2 SSD'}</strong></div>
      <div><small>จอภาพ (Monitor)</small><strong>${pc.monitor || '23.8" IPS Full HD'}</strong></div>
      <div><small>ระบบปฏิบัติการ (OS)</small><strong>${pc.os || 'Windows 11 Pro 64-bit'}</strong></div>
      <div><small>ผู้รับผิดชอบ / ใช้งาน</small><strong>${pc.user || 'เจ้าหน้าที่ประจำจุดบริการ'}</strong></div>
    `;

    // 4. Clinical Systems, Software & Peripherals
    document.getElementById('pc-software').innerHTML = `
      <small>ซอฟต์แวร์ระบบโรงพยาบาล & อุปกรณ์ต่อพ่วง</small>
      <strong>💿 ${pc.software || 'HOSxP XE, Smart Card Agent, MOPH Claim'}</strong>
      <div style="font-size:11px;color:#cbd5e1;margin-top:3px;">🔌 อุปกรณ์ต่อพ่วง: ${pc.peripherals || 'เครื่องอ่านบัตร Smart Card, UPS 1000VA'}</div>
    `;
    modal.classList.remove('hidden');
  }

  function closePcModal() {
    const modal = document.getElementById('pc-modal');
    if (modal) modal.classList.add('hidden');
  }

  const pcCloseBtn = document.getElementById('pc-close');
  if (pcCloseBtn) pcCloseBtn.onclick = closePcModal;

  // Remote IP Copy Event Handlers
  const pcCopyIpBtn = document.getElementById('pc-copy-ip-btn');
  if (pcCopyIpBtn) {
    pcCopyIpBtn.onclick = () => {
      if (!currentPcIp || currentPcIp === '-') return;
      navigator.clipboard.writeText(currentPcIp).then(() => {
        const copyBtnText = document.getElementById('pc-copy-btn-text');
        if (copyBtnText) copyBtnText.innerText = 'คัดลอกแล้ว!';
        pcCopyIpBtn.classList.add('copied');
        showToast(`📋 คัดลอก IP: ${currentPcIp} เรียบร้อยแล้ว (พร้อมวางในโปรแกรมรีโมท)`);
        setTimeout(() => {
          if (copyBtnText) copyBtnText.innerText = 'คัดลอก IP';
          pcCopyIpBtn.classList.remove('copied');
        }, 2200);
      }).catch(() => {
        showToast(`IP: ${currentPcIp}`);
      });
    };
  }

  const pcCopyRdpBtn = document.getElementById('pc-copy-rdp-btn');
  if (pcCopyRdpBtn) {
    pcCopyRdpBtn.onclick = () => {
      if (!currentPcIp || currentPcIp === '-') return;
      const cmd = `mstsc /v:${currentPcIp}`;
      navigator.clipboard.writeText(cmd).then(() => {
        showToast(`🖥️ คัดลอกคำสั่ง Remote Desktop: ${cmd}`);
      }).catch(() => {
        showToast(cmd);
      });
    };
  }

  const pcCopyPingBtn = document.getElementById('pc-copy-ping-btn');
  if (pcCopyPingBtn) {
    pcCopyPingBtn.onclick = () => {
      if (!currentPcIp || currentPcIp === '-') return;
      const cmd = `ping -t ${currentPcIp}`;
      navigator.clipboard.writeText(cmd).then(() => {
        showToast(`⚡ คัดลอกคำสั่ง Ping: ${cmd}`);
      }).catch(() => {
        showToast(cmd);
      });
    };
  }

  // Deadlock Banner Actions
  const dlCopyQueryBtn = document.getElementById('dl-copy-query-btn');
  if (dlCopyQueryBtn) {
    dlCopyQueryBtn.onclick = () => {
      const q = document.getElementById('dl-query-sql')?.innerText || '';
      if (!q) return;
      navigator.clipboard.writeText(q).then(() => {
        showToast('📋 คัดลอกคำสั่ง SQL ที่รอค้างเรียบร้อยแล้ว');
      });
    };
  }

  const dlKillBtn = document.getElementById('dl-kill-btn');
  if (dlKillBtn) {
    dlKillBtn.onclick = () => {
      const cmd = document.getElementById('dl-kill-cmd')?.innerText || 'KILL 84920;';
      navigator.clipboard.writeText(cmd).then(() => {
        showToast(`⚡ คัดลอกคำสั่ง MySQL: ${cmd} สำเร็จ (พร้อมรันเพื่อปลด Deadlock)`);
      });
    };
  }

  const dlResolveBtn = document.getElementById('dl-resolve-btn');
  if (dlResolveBtn) {
    dlResolveBtn.onclick = () => {
      if (currentPcIp && K.clearDeadlock) {
        K.clearDeadlock(currentPcIp);
        showToast(`✅ ปลดล็อคสถานะ Deadlock สำหรับ IP ${currentPcIp} เรียบร้อยแล้ว`);
        if (currentPcObject) showPcModal(currentPcObject);
        refreshCurrentInteriorIfActive();
        updateDeadlockStatusEverywhere();
      }
    };
  }

  const pcToggleDlBtn = document.getElementById('pc-toggle-deadlock-btn');
  if (pcToggleDlBtn) {
    pcToggleDlBtn.onclick = (e) => {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      if (!currentPcIp || currentPcIp === '-') return;
      if (K.toggleDeadlock) {
        const isNowDl = K.toggleDeadlock(currentPcIp, {
          pcCode: currentPcObject?.code,
          pcName: currentPcObject?.name,
          location: currentPcObject?.role
        });
        showToast(isNowDl ? `⚠️ จำลอง Deadlock ที่ IP: ${currentPcIp}` : `✅ เคลียร์ Deadlock ที่ IP: ${currentPcIp}`);
        if (currentPcObject) showPcModal(currentPcObject);
        refreshCurrentInteriorIfActive();
        updateDeadlockStatusEverywhere();
      }
    };
  }

  // MAC Address Copy Handler
  const pcCopyMacBtn = document.getElementById('pc-copy-mac-btn');
  if (pcCopyMacBtn) {
    pcCopyMacBtn.onclick = () => {
      const macVal = document.getElementById('pc-mac-text')?.innerText;
      if (!macVal || macVal === '-') return;
      navigator.clipboard.writeText(macVal).then(() => {
        const copyBtnText = document.getElementById('pc-copy-mac-btn-text');
        if (copyBtnText) copyBtnText.innerText = 'คัดลอกแล้ว!';
        pcCopyMacBtn.classList.add('copied');
        showToast(`📋 คัดลอก MAC Address: ${macVal} เรียบร้อยแล้ว`);
        setTimeout(() => {
          if (copyBtnText) copyBtnText.innerText = 'คัดลอก MAC';
          pcCopyMacBtn.classList.remove('copied');
        }, 2200);
      });
    };
  }

  // Switch View Link Handler
  const pcSwitchViewBtn = document.getElementById('pc-switch-view-btn');
  if (pcSwitchViewBtn) {
    pcSwitchViewBtn.onclick = () => {
      const sId = currentPcObject?.switchId || 'cisco-sg250';
      closePcModal();
      openServerModal(sId);
      setTimeout(() => {
        showSimulatedConsole(sId);
      }, 350);
    };
  }

  // Listen for MAC IP dynamic tracking updates
  window.addEventListener('kss-mac-ip-updated', (e) => {
    if (currentPcObject && currentPcObject.mac === e.detail.mac) {
      currentPcObject.ip = e.detail.ip;
      showPcModal(currentPcObject);
    }
  });

  // --- Toast Notification ---
  function showToast(msg) {
    const toast = document.getElementById('toast-notify');
    if (!toast) return;
    toast.innerText = msg;
    toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2800);
  }

  // --- Copy Helper ---
  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast(successMsg || '✓ คัดลอกสำเร็จ');
      }).catch(() => {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg || '✓ คัดลอกสำเร็จ');
    } catch (e) {
      alert('คัดลอก: ' + text);
    }
    document.body.removeChild(ta);
  }

  // --- Deadlock Status & Navigation Helpers ---
  function updateInteriorPcStatusInPlace() {
    if (state.mode !== 'interior') return;

    // 1. Update 3D screen meshes in-place
    interiorGroup.traverse(function(obj) {
      if (obj.isMesh && obj.userData && obj.userData.pcInfo) {
        const pc = obj.userData.pcInfo;
        const isOnline = K.isPcOnline ? K.isPcOnline(pc) : true;
        const isDl = (K.getDeadlock ? (K.getDeadlock(pc.ip) || K.getDeadlock(pc.code)) : null);

        if (obj.material) {
          if (!obj.userData._baseMat) {
            obj.userData._baseMat = obj.material;
            obj.material = obj.material.clone();
          }
          if (isDl) {
            if (obj.material.emissive) {
              obj.material.emissive.setHex(0xdc2626);
              obj.material.emissiveIntensity = 0.85;
            }
            if (obj.material.color && obj.material.color.getHex() !== 0x0f172a && obj.material.color.getHex() !== 0x1e293b && obj.material.color.getHex() !== 0x334155) {
              obj.material.color.setHex(0xb91c1c);
            }
          } else if (!isOnline) {
            if (obj.material.emissive) {
              obj.material.emissive.setHex(0xef4444);
              obj.material.emissiveIntensity = 0.35;
            }
            if (obj.material.color && obj.material.color.getHex() !== 0x0f172a && obj.material.color.getHex() !== 0x1e293b && obj.material.color.getHex() !== 0x334155) {
              obj.material.color.setHex(0x991b1b);
            }
          } else {
            if (obj.material.emissive) {
              obj.material.emissive.setHex(0x22c55e);
              obj.material.emissiveIntensity = 0.55;
            }
            if (obj.material.color && obj.material.color.getHex() !== 0x0f172a && obj.material.color.getHex() !== 0x1e293b && obj.material.color.getHex() !== 0x334155) {
              obj.material.color.setHex(0x16a34a);
            }
          }
        }
      }
    });

    // 2. Update CSS2D label tags in-place without removing DOM nodes
    interiorGroup.traverse(function(child) {
      if (child.isCSS2DObject && child.element && child.element._pcInfo) {
        const pcInfo = child.element._pcInfo;
        if (K.resolvePc) K.resolvePc(pcInfo);
        const dl = (pcInfo && K.getDeadlock) ? (K.getDeadlock(pcInfo.ip) || K.getDeadlock(pcInfo.code)) : null;
        const isLan = K.isLanConnected ? K.isLanConnected(pcInfo) : true;
        const isOnline = K.isPcOnline ? K.isPcOnline(pcInfo) : true;
        const cleanName = child.element._baseText || '';

        if (dl) {
          child.element.className = 'int-label pc-tag deadlock';
          child.element.innerHTML = `⚠️ <strong>DEADLOCK</strong> • ${cleanName}`;
          child.element.title = `⚠️ เครื่องนี้ติด Database Deadlock (${dl.table})! คลิกเพื่อดูรายละเอียดและสั่ง Kill Thread`;
        } else if (isOnline) {
          child.element.className = 'int-label pc-tag pc-online';
          child.element.innerHTML = `🟢 🖥️ ${cleanName}`;
          child.element.title = `🟢 เปิดใช้งานและต่อสาย LAN เรียบร้อย (Online / Link Up) - คลิกเพื่อดูรายละเอียดสเปก`;
        } else if (!isLan) {
          child.element.className = 'int-label pc-tag pc-offline pc-lan-down';
          child.element.innerHTML = `🔴 🖥️ ${cleanName} <span class="pc-off-badge">ไม่ได้ต่อ LAN</span>`;
          child.element.title = `🔴 ไม่ได้เชื่อมต่อสาย LAN (Link Down) - คลิกเพื่อดูพอร์ตสวิตช์และสเปก`;
        } else {
          child.element.className = 'int-label pc-tag pc-offline';
          child.element.innerHTML = `🔴 🖥️ ${cleanName} <span class="pc-off-badge">ปิดใช้งาน</span>`;
          child.element.title = `🔴 ไม่ได้เปิดใช้งาน (Offline) - คลิกเพื่อดูรายละเอียดสเปก`;
        }
      }
    });

    // 3. Update sidebar items in-place without clearing list
    const listEl = document.getElementById('int-list');
    if (listEl) {
      const lis = listEl.querySelectorAll('li');
      lis.forEach(li => {
        if (li._pcInfo) {
          const pcInfo = li._pcInfo;
          const dl = (pcInfo && K.getDeadlock) ? (K.getDeadlock(pcInfo.ip) || K.getDeadlock(pcInfo.code)) : null;
          const isLan = K.isLanConnected ? K.isLanConnected(pcInfo) : true;
          const isOnline = K.isPcOnline ? K.isPcOnline(pcInfo) : true;
          const qEl = li.querySelector('.q');
          if (qEl) {
            if (dl) {
              qEl.className = 'q deadlock';
              qEl.innerText = `⚠️ Deadlock (${dl.table || 'DB Lock'})`;
            } else if (isOnline) {
              qEl.className = 'q online';
              qEl.innerText = '🟢 เปิดใช้งาน';
            } else if (!isLan) {
              qEl.className = 'q offline';
              qEl.innerText = '🔴 ไม่ได้ต่อ LAN';
            } else {
              qEl.className = 'q offline';
              qEl.innerText = '🔴 ไม่ได้เปิดใช้งาน';
            }
          }
        }
      });
    }
  }

  function refreshCurrentInteriorIfActive() {
    updateInteriorPcStatusInPlace();
  }

  function updateDeadlockStatusEverywhere() {
    const btn = document.getElementById('btn-deadlock-alert');
    const countEl = document.getElementById('deadlock-count');
    const list = (K.getAllDeadlocks ? K.getAllDeadlocks() : []);
    if (btn && countEl) {
      if (list.length > 0) {
        btn.classList.remove('hidden');
        countEl.innerText = list.length;
        btn.title = `ตรวจพบ ${list.length} เครื่องติด Database Deadlock ใน HOSxP (คลิกเพื่อดูและปลดล็อค)`;
      } else {
        btn.classList.add('hidden');
      }
    }
    const serverModal = document.getElementById('server-modal');
    if (serverModal && !serverModal.classList.contains('hidden')) {
      renderServerCards();
    }
  }

  function inspectDeadlockedPc(dl) {
    if (!dl) return;
    const bId = dl.buildingId || 'opd';
    const b = (K.BUILDINGS || []).find(x => x.id === bId || x.interior === bId);
    if (b) {
      selectBuilding(b);
      enterInterior(b);
      setTimeout(() => {
        showPcModal({
          code: dl.pcCode,
          name: dl.pcName,
          ip: dl.ip,
          role: dl.location,
          status: '⚠️ DEADLOCK (ติดล็อค DB)'
        });
      }, 450);
    } else {
      showPcModal({
        code: dl.pcCode,
        name: dl.pcName,
        ip: dl.ip,
        role: dl.location,
        status: '⚠️ DEADLOCK (ติดล็อค DB)'
      });
    }
  }

  // --- Server & Controller Dashboard Logic ---
  let activeServerFilter = 'all';
  let activeServerSearch = '';
  const revealedPasswords = new Set();

  function renderServerCards(targetServerId = null) {
    const container = document.getElementById('server-cards-grid');
    if (!container) return;
    const devices = K.SERVER_DEVICES || [];
    container.innerHTML = '';

    const filtered = devices.filter(d => {
      const matchType = activeServerFilter === 'all' || d.type === activeServerFilter;
      const q = activeServerSearch.toLowerCase().trim();
      const matchSearch = !q ||
        d.name.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        d.role.toLowerCase().includes(q) ||
        d.typeName.toLowerCase().includes(q);
      return matchType && matchSearch;
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; color: #94a3b8;">
          <div style="font-size: 32px; margin-bottom: 8px;">🔍</div>
          <div>ไม่พบอุปกรณ์เครื่องแม่ข่ายที่ตรงกับคำค้นหา</div>
        </div>
      `;
      return;
    }

    const allDls = (K.getAllDeadlocks ? K.getAllDeadlocks() : []);

    filtered.forEach(d => {
      const card = document.createElement('div');
      card.className = 'server-card';
      card.id = `server-card-${d.id}`;
      if (targetServerId && d.id === targetServerId) {
        card.style.borderColor = '#38bdf8';
        card.style.boxShadow = '0 0 20px rgba(56, 189, 248, 0.5)';
      }

      const isPassRevealed = revealedPasswords.has(d.id);
      const displayPass = isPassRevealed ? d.password : '••••••••••••';
      const isDbHost = (d.id === 'proxmox-dell' || d.id === 'proxmox-hpe');
      const dlBadge = (isDbHost && allDls.length > 0)
        ? `<span class="sc-deadlock-pill" title="มี ${allDls.length} เครื่องลูกข่ายติดปัญหา Deadlock ในฐานข้อมูล">⚠️ ${allDls.length} Deadlock Conflict</span>`
        : '';

      card.innerHTML = `
        <div class="sc-header">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="sc-type-pill sc-type-${d.type}">${d.typeName}</span>
            <span class="sc-loc-pill">📍 ${d.location}</span>
            ${dlBadge}
          </div>
          <span class="sc-status-pill">🟢 Online (${d.ping})</span>
        </div>

        <div>
          <h4 class="sc-title">${d.no ? `[#${d.no}] ` : ''}${d.name}</h4>
          <div class="sc-model">${d.model}</div>
        </div>

        <div class="sc-role">${d.role}</div>

        <div class="sc-ip-box">
          <span style="color:#94a3b8;font-size:11px;">📡 IP Address & Port:</span>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="sc-ip-val">${d.ip}</span>
            <button class="sc-copy-btn" data-copy="${d.ip}" title="คัดลอก IP">📋</button>
          </div>
        </div>

        <div class="sc-cred-box">
          <div class="sc-cred-row">
            <span class="sc-cred-label">👤 Username:</span>
            <div class="sc-cred-val-wrap">
              <span class="sc-cred-val">${d.username}</span>
              <button class="sc-copy-btn" data-copy="${d.username}" title="คัดลอก Username">📋</button>
            </div>
          </div>
          <div class="sc-cred-row">
            <span class="sc-cred-label">🔑 Password:</span>
            <div class="sc-cred-val-wrap">
              <span class="sc-cred-val" id="pass-txt-${d.id}">${displayPass}</span>
              <button class="sc-eye-btn" data-toggle-pass="${d.id}" title="${isPassRevealed ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}">${isPassRevealed ? '👁️‍🗨️' : '👁️'}</button>
              <button class="sc-copy-btn" data-copy="${d.password}" title="คัดลอก Password">📋</button>
            </div>
          </div>
        </div>

        <div class="sc-telemetry">
          <div class="sc-tel-item">
            <small>CPU Load</small>
            <strong>${d.cpuUsage}%</strong>
          </div>
          <div class="sc-tel-item">
            <small>Memory</small>
            <strong>${d.ramUsage}%</strong>
          </div>
          <div class="sc-tel-item">
            <small>Temp / อุณหภูมิ</small>
            <strong>${d.temp}</strong>
          </div>
        </div>

        <div class="sc-actions">
          <button class="sc-btn-login" data-login-url="${d.url}" title="เปิดหน้าต่างเข้าสู่ระบบ Web GUI จริง">
            🚀 เข้าสู่ระบบ Web Console
          </button>
          <button class="sc-btn-sim" data-sim-id="${d.id}" title="เปิดหน้าจอควบคุมจำลองแบบ Real-time">
            🖥️ หน้าจอควบคุม
          </button>
        </div>
      `;

      // Event listeners for card buttons
      card.querySelectorAll('.sc-copy-btn').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const val = btn.getAttribute('data-copy');
          copyText(val, `✓ คัดลอก "${val}" สำเร็จ`);
        };
      });

      const eyeBtn = card.querySelector(`[data-toggle-pass="${d.id}"]`);
      if (eyeBtn) {
        eyeBtn.onclick = (e) => {
          e.stopPropagation();
          if (revealedPasswords.has(d.id)) {
            revealedPasswords.delete(d.id);
          } else {
            revealedPasswords.add(d.id);
          }
          const passEl = document.getElementById(`pass-txt-${d.id}`);
          const isRev = revealedPasswords.has(d.id);
          if (passEl) passEl.innerText = isRev ? d.password : '••••••••••••';
          eyeBtn.innerText = isRev ? '👁️‍🗨️' : '👁️';
          eyeBtn.title = isRev ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน';
        };
      }

      const loginBtn = card.querySelector('.sc-btn-login');
      if (loginBtn) {
        loginBtn.onclick = (e) => {
          e.stopPropagation();
          const url = loginBtn.getAttribute('data-login-url');
          showToast(`🚀 กำลังเปิดเข้าสู่ระบบ: ${url}\n(User: ${d.username})`);
          window.open(url, '_blank');
        };
      }

      const simBtn = card.querySelector('.sc-btn-sim');
      if (simBtn) {
        simBtn.onclick = (e) => {
          e.stopPropagation();
          showSimulatedConsole(d.id);
        };
      }

      container.appendChild(card);
    });

    // Update Deadlock Alert Banner in Server Modal
    const serverDlBanner = document.getElementById('server-deadlock-banner');
    if (serverDlBanner) {
      if (allDls.length > 0) {
        serverDlBanner.classList.remove('hidden');
        const firstDl = allDls[0];
        const descEl = document.getElementById('server-deadlock-desc');
        if (descEl) {
          descEl.innerText = `พบเครื่องลูกข่าย ${firstDl.pcCode || ''} (IP: ${firstDl.ip}) กำลังรอแถวข้อมูลตาราง ${firstDl.table || 'ovst'} ที่ติดล็อค (${firstDl.lockTime || '184 วินาที'})`;
        }
        const jumpBtn = document.getElementById('server-deadlock-jump-btn');
        if (jumpBtn) {
          jumpBtn.onclick = () => {
            closeServerModal();
            inspectDeadlockedPc(firstDl);
          };
        }
      } else {
        serverDlBanner.classList.add('hidden');
      }
    }

    if (targetServerId) {
      setTimeout(() => {
        const el = document.getElementById(`server-card-${targetServerId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
  }

  function openServerModal(targetServerId = null) {
    const modal = document.getElementById('server-modal');
    if (!modal) return;
    if (targetServerId) {
      activeServerFilter = 'all';
      document.querySelectorAll('#server-filter-pills .filter-btn').forEach(b => {
        if (b.getAttribute('data-type') === 'all') b.classList.add('active');
        else b.classList.remove('active');
      });
    }
    renderServerCards(targetServerId);
    modal.classList.remove('hidden');
  }
  window.openServerModal = openServerModal;

  function closeServerModal() {
    const modal = document.getElementById('server-modal');
    if (modal) modal.classList.add('hidden');
  }
  window.closeServerModal = closeServerModal;

  // Filter & Search bindings
  const filterPills = document.querySelectorAll('#server-filter-pills .filter-btn');
  filterPills.forEach(btn => {
    btn.onclick = () => {
      filterPills.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeServerFilter = btn.getAttribute('data-type') || 'all';
      renderServerCards();
    };
  });

  const searchInput = document.getElementById('server-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      activeServerSearch = e.target.value;
      renderServerCards();
    };
  }

  const serverCloseBtn = document.getElementById('server-modal-close');
  if (serverCloseBtn) serverCloseBtn.onclick = closeServerModal;

  const serverRefreshBtn = document.getElementById('server-refresh-btn');
  if (serverRefreshBtn) {
    serverRefreshBtn.onclick = () => {
      serverRefreshBtn.innerHTML = '⏳ กำลัง Ping...';
      setTimeout(() => {
        serverRefreshBtn.innerHTML = '🔄 ทดสอบเชื่อมต่อ';
        showToast('🟢 ตรวจสอบสถานะการเชื่อมต่อ: 9/9 เครื่อง ตอบสนองปกติ (Ping < 2ms)');
        renderServerCards();
      }, 600);
    };
  }

  const btnServerToolbar = document.getElementById('btn-server');
  if (btnServerToolbar) {
    btnServerToolbar.onclick = () => {
      openServerModal();
    };
  }

  // --- Simulated Console / Web GUI Preview ---
  function showSimulatedConsole(devId) {
    const d = (K.SERVER_DEVICES || []).find(x => x.id === devId);
    if (!d) return;

    const modal = document.getElementById('server-console-modal');
    if (!modal) return;

    document.getElementById('cs-icon').innerText = d.type === 'firewall' ? '🛡️' : (d.type === 'controller' ? '⚡' : '🖥️');
    document.getElementById('cs-title').innerText = `${d.name} — Web Management Console`;
    document.getElementById('cs-subtitle').innerText = d.url;

    const openRealBtn = document.getElementById('cs-open-real-btn');
    if (openRealBtn) {
      openRealBtn.onclick = () => {
        window.open(d.url, '_blank');
      };
    }

    const bodyEl = document.getElementById('cs-body');
    let contentHtml = '';

    if (d.id === 'proxmox-dell' || d.id === 'proxmox-hpe') {
      const isDell = d.id === 'proxmox-dell';
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#e06000;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">PROXMOX VE</span>
              <strong style="font-size:15px;color:#f8fafc;">${isDell ? 'pve-dell-t440' : 'pve-hpe-dl360'} (Cluster Node)</strong>
              <span class="chip" style="background:#22c55e;color:#052e16;">🟢 Standalone Node / Quorum OK</span>
            </div>
            <div style="font-size:12px;color:#94a3b8;">
              Logged in as: <strong style="color:#38bdf8;">${d.username}@pam</strong> | Uptime: ${d.uptime}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 2fr;gap:14px;">
            <div style="background:#0f172a;border-radius:8px;padding:12px;">
              <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">📁 Virtual Machines & CTs</div>
              <ul style="list-style:none;margin:0;padding:0;font-size:12px;display:flex;flex-direction:column;gap:6px;">
                <li style="background:#1e293b;padding:6px 10px;border-radius:6px;display:flex;justify-content:space-between;">
                  <span>🖥️ 100 (HOSxP-Database-Master)</span>
                  <span style="color:#22c55e;">🟢 Running</span>
                </li>
                <li style="background:#1e293b;padding:6px 10px;border-radius:6px;display:flex;justify-content:space-between;">
                  <span>🖥️ 101 (PACS-Imaging-Archive)</span>
                  <span style="color:#22c55e;">🟢 Running</span>
                </li>
                <li style="background:#1e293b;padding:6px 10px;border-radius:6px;display:flex;justify-content:space-between;">
                  <span>🖥️ 102 (LIS-Laboratory-Gateway)</span>
                  <span style="color:#22c55e;">🟢 Running</span>
                </li>
                <li style="background:#1e293b;padding:6px 10px;border-radius:6px;display:flex;justify-content:space-between;">
                  <span>🖥️ 103 (Active-Directory-DC)</span>
                  <span style="color:#22c55e;">🟢 Running</span>
                </li>
                <li style="background:#1e293b;padding:6px 10px;border-radius:6px;display:flex;justify-content:space-between;">
                  <span>🖥️ 104 (Smart-Hospital-API)</span>
                  <span style="color:#22c55e;">🟢 Running</span>
                </li>
              </ul>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px;">
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
                <div style="background:#0f172a;padding:12px;border-radius:8px;text-align:center;">
                  <small style="color:#94a3b8;">CPU Usage</small>
                  <div style="font-size:20px;font-weight:700;color:#38bdf8;margin:4px 0;">${d.cpuUsage}%</div>
                  <small style="color:#64748b;">${d.cpu}</small>
                </div>
                <div style="background:#0f172a;padding:12px;border-radius:8px;text-align:center;">
                  <small style="color:#94a3b8;">RAM Usage</small>
                  <div style="font-size:20px;font-weight:700;color:#22c55e;margin:4px 0;">${d.ramUsage}%</div>
                  <small style="color:#64748b;">${d.ram}</small>
                </div>
                <div style="background:#0f172a;padding:12px;border-radius:8px;text-align:center;">
                  <small style="color:#94a3b8;">Storage RAID</small>
                  <div style="font-size:20px;font-weight:700;color:#f59e0b;margin:4px 0;">${d.storageUsage}%</div>
                  <small style="color:#64748b;">${d.storage}</small>
                </div>
              </div>

              <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12px;">
                <strong style="color:#f8fafc;">📋 ข้อมูลการเข้าสู่ระบบ:</strong>
                <div style="margin-top:6px;display:flex;gap:18px;color:#cbd5e1;">
                  <div>URL: <code style="color:#38bdf8;">${d.url}</code></div>
                  <div>User: <code style="color:#f8fafc;">${d.username}</code></div>
                  <div>Password: <code style="color:#f8fafc;">${d.password}</code></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'idrac-dell') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">DELL iDRAC9</span>
              <strong style="font-size:15px;color:#f8fafc;">Integrated Dell Remote Access Controller 9 Enterprise</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 System Health: Healthy</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Power State</small>
              <div style="font-size:18px;font-weight:700;color:#22c55e;">🟢 ON (Operational)</div>
              <small style="color:#64748b;">${d.power}</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Thermal & Fans</small>
              <div style="font-size:18px;font-weight:700;color:#38bdf8;">${d.temp} / 3,240 RPM</div>
              <small style="color:#64748b;">Sensor Fan 1–4 Normal</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Virtual Console</small>
              <div style="font-size:18px;font-weight:700;color:#f59e0b;">HTML5 Active</div>
              <small style="color:#64748b;">KVM Redirection Ready</small>
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเชื่อมต่อรีโมตคอนโทรลเลอร์:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.150.12</strong></div>
              <div>Username: <strong style="color:#f8fafc;">root</strong></div>
              <div>Password: <strong style="color:#f8fafc;">Ks@042766054$</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ilo-hpe') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#059669;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">HPE iLO 5</span>
              <strong style="font-size:15px;color:#f8fafc;">HPE Integrated Lights-Out 5 (iLO 5) Advanced</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 Overall Security: OK</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Server Subsystem</small>
              <div style="font-size:16px;font-weight:700;color:#22c55e;">HPE ProLiant DL360</div>
              <small style="color:#64748b;">1U Dual-Socket Rack</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Diagnostic Status</small>
              <div style="font-size:16px;font-weight:700;color:#38bdf8;">Sensors 3D (All OK)</div>
              <small style="color:#64748b;">Processors, Memory, Temp</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Redundant Power</small>
              <div style="font-size:16px;font-weight:700;color:#f59e0b;">Dual Flex Slot (Good)</div>
              <small style="color:#64748b;">Platinum 500W Redundant</small>
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเชื่อมต่อ iLO คอนโทรลเลอร์:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.150.11</strong></div>
              <div>Username: <strong style="color:#f8fafc;">Administrator</strong></div>
              <div>Password: <strong style="color:#f8fafc;">Q68TBKFB</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'fortigate' || d.id === 'fortigate-core') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#dc2626;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">FORTINET FORTIOS</span>
              <strong style="font-size:15px;color:#f8fafc;">ไฟร์วอลล์หลัก (FortiGate 120G Firewall)</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 Security Fabric: Active</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Network Throughput</small>
              <div style="font-size:18px;font-weight:700;color:#38bdf8;">380 Mbps</div>
              <small style="color:#64748b;">WAN 1 Gbps Fiber Link</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Threat Prevention</small>
              <div style="font-size:18px;font-weight:700;color:#22c55e;">0 Critical Alerts</div>
              <small style="color:#64748b;">IPS, Antivirus, WebFilter</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">SSL-VPN Tunnels</small>
              <div style="font-size:18px;font-weight:700;color:#f59e0b;">14 Active Users</div>
              <small style="color:#64748b;">Site-to-Site MoPH Connected</small>
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ FortiGate Admin GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;flex-wrap:wrap;">
              <div>IP ไฟร์วอลล์: <strong style="color:#38bdf8;font-size:14px;">10.10.10.1</strong> <span style="color:#94a3b8;font-size:11px;">(VLAN 10 / 192.168.2.1)</span></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">qwertyuiop</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'cisco-sg250') {
      const tonoliRecord = K.getPcByMac ? K.getPcByMac('D8:5E:D3:4A:2C:9B') : null;
      const tonoliIp = tonoliRecord?.currentIp || '10.10.20.147';
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">CISCO SMART SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location} (ตู้ Rack A)</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 26-Port Gigabit Core Switch (VLAN Manager)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Firmware & OS</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">v2.5.9.15</div>
              <small style="color:#64748b;">Cisco SG250-26</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">22 / 26 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">VLANs Configured</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">VLAN 10, 20, 100, 150</div>
              <small style="color:#64748b;">802.1Q Multi-VLAN</small>
            </div>
          </div>

          <!-- Health Insurance Department (VLAN 20) Switch Port Table -->
          <div style="background:#022c22;border:1.5px solid #22c55e;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="background:#22c55e;color:#052e16;padding:2px 8px;border-radius:6px;font-weight:800;font-size:11px;">VLAN 20 • ACTIVE PORTS</span>
                <strong style="color:#86efac;font-size:13px;">กลุ่มคอมพิวเตอร์ห้องงานประกันสุขภาพยุทธศาสตร์ (4 เครื่อง)</strong>
              </div>
              <span style="font-size:11px;color:#a7f3d0;font-weight:600;">⚡ 1000 Mbps Full Duplex (Links Up 🟢)</span>
            </div>
            
            <div style="display:grid;grid-template-columns:repeat(2, 1fr);gap:8px;font-size:11px;">
              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port GE7: คอมประกันสุขภาพ 1</span>
                  <span style="color:#fef08a;">NIRUN-PC</span>
                </div>
                <div style="color:#cbd5e1;display:flex;gap:12px;">
                  <span>IP: <strong style="color:#38bdf8;">10.10.20.21</strong></span>
                  <span>MAC: <strong style="color:#fbbf24;font-family:monospace;">14:B3:1F:28:9A:11</strong></span>
                  <span>เต้ารับ: <strong style="color:#f8fafc;">OPD-ADM-01</strong></span>
                </div>
              </div>

              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port GE8: คอมประกันสุขภาพ 2</span>
                  <span style="color:#fef08a;">TONOLI-PC</span>
                </div>
                <div style="color:#cbd5e1;display:flex;gap:12px;">
                  <span>IP: <strong style="color:#38bdf8;">10.10.20.147</strong></span>
                  <span>MAC: <strong style="color:#fbbf24;font-family:monospace;">D8:5E:D3:4A:2C:9B</strong></span>
                  <span>เต้ารับ: <strong style="color:#f8fafc;">OPD-ADM-02</strong></span>
                </div>
              </div>

              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port GE9: คอมประกันสุขภาพ 3</span>
                  <span style="color:#fef08a;">พี่ติ๊ก</span>
                </div>
                <div style="color:#cbd5e1;display:flex;gap:12px;">
                  <span>IP: <strong style="color:#38bdf8;">10.10.20.111</strong></span>
                  <span>MAC: <strong style="color:#fbbf24;font-family:monospace;">2C:F0:5D:8B:4E:33</strong></span>
                  <span>เต้ารับ: <strong style="color:#f8fafc;">OPD-ADM-03</strong></span>
                </div>
              </div>

              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port GE10: คอมประกันสุขภาพ 4</span>
                  <span style="color:#fef08a;">DESKTOP-HOGODQJ</span>
                </div>
                <div style="color:#cbd5e1;display:flex;gap:12px;">
                  <span>IP: <strong style="color:#38bdf8;">10.10.20.135</strong></span>
                  <span>MAC: <strong style="color:#fbbf24;font-family:monospace;">50:EB:71:A9:3D:44</strong></span>
                  <span>เต้ารับ: <strong style="color:#f8fafc;">OPD-ADM-04</strong></span>
                </div>
              </div>

              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port GE11: โต๊ะคอมแพทย์แผนไทย 1</span>
                  <span style="color:#fef08a;">PAN21</span>
                </div>
                <div style="color:#cbd5e1;display:flex;gap:12px;">
                  <span>IP: <strong style="color:#38bdf8;">10.10.20.13</strong></span>
                  <span>MAC: <strong style="color:#fbbf24;font-family:monospace;">44:8A:5B:91:D2:13</strong></span>
                  <span>เต้ารับ: <strong style="color:#f8fafc;">THAI-MED-01</strong></span>
                </div>
              </div>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์หลัก Cisco SG250-26 (Port Matrix 1–26):</div>
            <div style="display:grid;grid-template-columns:repeat(13, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 26}, (_, i) => {
                const pNum = i + 1;
                const isInsurancePort = (pNum >= 7 && pNum <= 11);
                const isConnected = pNum <= 22;
                let desc = `GE${pNum}`;
                if (pNum === 1) desc = 'Fortigate';
                else if (pNum === 2) desc = 'MikroTik';
                else if (pNum === 3) desc = 'Dell T440';
                else if (pNum === 4) desc = 'HPE DL360';
                else if (pNum === 5) desc = 'NAS Storage';
                else if (pNum === 6) desc = 'iDRAC Host';
                else if (pNum === 7) desc = 'NIRUN-PC';
                else if (pNum === 8) desc = 'TONOLI-PC';
                else if (pNum === 9) desc = 'พี่ติ๊ก';
                else if (pNum === 10) desc = 'HOGODQJ';
                else if (pNum === 11) desc = 'PAN21 (แผนไทย)';
                else if (pNum >= 12 && pNum <= 22) desc = `Dist ${pNum}`;
                else if (pNum >= 25) desc = 'SFP Fiber';

                const borderCol = isInsurancePort ? '#4ade80' : (isConnected ? '#22c55e' : '#475569');
                const bgCol = isInsurancePort ? 'rgba(34,197,94,0.35)' : (isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)');
                return `
                  <div style="background:${bgCol};border:1.5px solid ${borderCol};border-radius:5px;padding:4px 2px;${isInsurancePort ? 'box-shadow:0 0 10px rgba(74,222,128,0.5);' : ''}">
                    <div style="color:${isInsurancePort ? '#86efac' : (isConnected ? '#4ade80' : '#64748b')};font-weight:700;">#${pNum}</div>
                    <div style="color:${isInsurancePort ? '#fef08a' : '#94a3b8'};font-size:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Cisco Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.2</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-opd') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location} (ตู้แร็คแขวนผนังช่อง 1)</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN31LB20R3'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">18 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Trunk)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับห้องเภสัช (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 18;
                let desc = `Port ${pNum}`;
                if (pNum >= 1 && pNum <= 7) desc = `คอมจ่ายยา ${pNum}`;
                else if (pNum === 8) desc = 'เครื่องพิมพ์ฉลาก';
                else if (pNum === 9) desc = 'เครื่องพิมพ์ใบสั่ง';
                else if (pNum === 24) desc = 'Uplink Core';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.6</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-xray') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (PACS/DICOM)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB90X7'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">16 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps (Jumbo Frame)</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับห้อง X-Ray (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 16 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'DR X-Ray Unit';
                else if (pNum === 2) desc = 'PACS Workstation 1';
                else if (pNum === 3) desc = 'PACS Workstation 2';
                else if (pNum === 4) desc = 'PC X-Ray (RIS)';
                else if (pNum === 5) desc = 'PC X-Ray 1';
                else if (pNum === 6) desc = 'Dry Laser Imager';
                else if (pNum === 7) desc = 'CR Digitizer';
                else if (pNum === 8) desc = 'Portable DR Unit';
                else if (pNum === 9) desc = 'Worklist Server';
                else if (pNum === 10) desc = 'AP Wi-Fi X-Ray';
                else if (pNum === 11) desc = 'IP Phone X-Ray';
                else if (pNum === 12) desc = 'CCTV ห้องตรวจ';
                else if (pNum === 13) desc = 'CCTV ห้องควบคุม';
                else if (pNum === 14) desc = 'Barcode Printer';
                else if (pNum === 15) desc = 'เครื่องพิมพ์ผล X-Ray';
                else if (pNum === 16) desc = 'สำรอง Mobile X-Ray';
                else if (pNum === 24) desc = 'Uplink Core SFP';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.7</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-drivers') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 16 Ports Managed Switch</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB80W1'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">10 / 16 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 16 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับตึก พขร. (Switch Port Matrix 1–16):</div>
            <div style="display:grid;grid-template-columns:repeat(8, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 16}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 10 || pNum === 16;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'PC 1669 Dispatch';
                else if (pNum === 2) desc = 'PC GPS Tracker';
                else if (pNum === 3) desc = 'Radio Base 1669';
                else if (pNum === 4) desc = 'CCTV โรงรถ 1';
                else if (pNum === 5) desc = 'CCTV โรงรถ 2';
                else if (pNum === 6) desc = 'CCTV สนง. พขร.';
                else if (pNum === 7) desc = 'AP Wi-Fi ตึก พขร.';
                else if (pNum === 8) desc = 'IP Phone 1669';
                else if (pNum === 9) desc = 'Printer ใบสั่งรถ';
                else if (pNum === 10) desc = 'สำรอง EMS Unit';
                else if (pNum === 16) desc = 'Uplink Core SFP';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.15</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-pcu') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (Primary Care)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB95P4'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">15 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับกลุ่มงาน PCU (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 15 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'PC ห้องตรวจ 1 (Vaccine)';
                else if (pNum === 2) desc = 'PC ห้องตรวจ 2 (Doctor)';
                else if (pNum === 3) desc = 'PC ห้องตรวจ 3';
                else if (pNum === 4) desc = 'PC คัดกรอง PCU 1';
                else if (pNum === 5) desc = 'PC คัดกรอง PCU 2';
                else if (pNum === 6) desc = 'PC ทันตกรรม PCU';
                else if (pNum === 7) desc = 'PC ส่งเสริมสุขภาพ';
                else if (pNum === 8) desc = 'PC เยี่ยมบ้าน HOSxP';
                else if (pNum === 9) desc = 'TV เรียกคิวหน้าห้อง';
                else if (pNum === 10) desc = 'AP Wi-Fi โถง PCU';
                else if (pNum === 11) desc = 'IP Phone คัดกรอง';
                else if (pNum === 12) desc = 'IP Phone ห้องตรวจ 2';
                else if (pNum === 13) desc = 'CCTV ทางเดิน PCU';
                else if (pNum === 14) desc = 'CCTV หน้าห้องตรวจ';
                else if (pNum === 15) desc = 'Printer ฉลาก/ใบสั่ง';
                else if (pNum === 24) desc = 'Uplink Core SFP';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.9</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-ipd') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (Inpatient Ward)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB98D2'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">18 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับตึกผู้ป่วยใน (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 18 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'PC โต๊ะคอม IPC 1';
                else if (pNum === 2) desc = 'PC โต๊ะคอม IPC 2';
                else if (pNum === 3) desc = 'PC โต๊ะคอม IPC 3';
                else if (pNum === 4) desc = 'Nurse Call Master';
                else if (pNum === 5) desc = 'Nurse Call Gateway';
                else if (pNum === 6) desc = 'Smart Ward Tablet 1';
                else if (pNum === 7) desc = 'Smart Ward Tablet 2';
                else if (pNum === 8) desc = 'CCTV หอผู้ป่วย 1';
                else if (pNum === 9) desc = 'CCTV หอผู้ป่วย 2';
                else if (pNum === 10) desc = 'CCTV Nurse Station';
                else if (pNum === 11) desc = 'AP Wi-Fi วอร์ดใน';
                else if (pNum === 12) desc = 'AP Wi-Fi แยกโรค';
                else if (pNum === 13) desc = 'IP Phone Nurse Station';
                else if (pNum === 14) desc = 'IP Phone แพทย์เวร';
                else if (pNum === 15) desc = 'Printer ใบ Admit IPD';
                else if (pNum === 16) desc = 'Printer ฉลากยา IPD';
                else if (pNum === 17) desc = 'ห้องแยกโรค Isolation 1';
                else if (pNum === 18) desc = 'ห้องแยกโรค Isolation 2';
                else if (pNum === 24) desc = 'Uplink Core SFP';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.8</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-psych') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (Psychiatric & Substance Clinic)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB99K5'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">14 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <!-- Psychiatric & Substance Clinic (VLAN 20) Switch Port Table -->
          <div style="background:#022c22;border:1.5px solid #22c55e;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="background:#22c55e;color:#052e16;padding:2px 8px;border-radius:6px;font-weight:800;font-size:11px;">VLAN 20 • ACTIVE PORTS</span>
                <strong style="color:#86efac;font-size:13px;">กลุ่มคอมพิวเตอร์ตึกจิตเวชและยาเสพติด (3 เครื่อง)</strong>
              </div>
              <span style="font-size:11px;color:#a7f3d0;font-weight:600;">⚡ 1000 Mbps Full Duplex (Links Up 🟢)</span>
            </div>
            
            <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;font-size:11px;">
              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port 1: คอมหัวหน้ากลุ่มงานฯ</span>
                  <span style="color:#fef08a;">CONSULT-PC</span>
                </div>
                <div style="color:#cbd5e1;display:flex;flex-direction:column;gap:2px;">
                  <div>IP: <strong style="color:#38bdf8;">10.10.20.108</strong></div>
                  <div>MAC: <strong style="color:#fbbf24;font-family:monospace;">70:85:C2:58:1A:3B</strong></div>
                  <div>เต้ารับ: <strong style="color:#f8fafc;">PSYCH-RM1-01</strong></div>
                </div>
              </div>

              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port 2: คอมพยาบาลจิตเวช 1</span>
                  <span style="color:#fef08a;">CSPC-PAN</span>
                </div>
                <div style="color:#cbd5e1;display:flex;flex-direction:column;gap:2px;">
                  <div>IP: <strong style="color:#38bdf8;">10.10.20.27</strong></div>
                  <div>MAC: <strong style="color:#fbbf24;font-family:monospace;">A4:BB:6D:3C:99:1F</strong></div>
                  <div>เต้ารับ: <strong style="color:#f8fafc;">PSYCH-RM2-01</strong></div>
                </div>
              </div>

              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port 3: คอมบำบัดยาเสพติด 2</span>
                  <span style="color:#fef08a;">DESKTOP-2JC9KOA</span>
                </div>
                <div style="color:#cbd5e1;display:flex;flex-direction:column;gap:2px;">
                  <div>IP: <strong style="color:#38bdf8;">10.10.20.126</strong></div>
                  <div>MAC: <strong style="color:#fbbf24;font-family:monospace;">BC:24:11:8E:72:4D</strong></div>
                  <div>เต้ารับ: <strong style="color:#f8fafc;">PSYCH-RM2-02</strong></div>
                </div>
              </div>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับตึกจิตเวชและยาเสพติด (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isPsychMapped = (pNum >= 1 && pNum <= 3);
                const isConnected = pNum <= 13 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'CONSULT-PC';
                else if (pNum === 2) desc = 'CSPC-PAN';
                else if (pNum === 3) desc = 'DESKTOP-2JC9KOA';
                else if (pNum === 4) desc = 'PC คัดกรองสุขภาพจิต';
                else if (pNum === 5) desc = 'Printer เวชระเบียนจิตเวช';
                else if (pNum === 6) desc = 'Printer ฉลากยาเมทาโดน';
                else if (pNum === 7) desc = 'CCTV ทางเดินหน้าห้อง';
                else if (pNum === 8) desc = 'CCTV ห้องสงบอารมณ์ 1';
                else if (pNum === 9) desc = 'CCTV ห้องสงบอารมณ์ 2';
                else if (pNum === 10) desc = 'AP Wi-Fi ตึกจิตเวช';
                else if (pNum === 11) desc = 'IP Phone ห้องทำงาน';
                else if (pNum === 12) desc = 'IP Phone ห้องบำบัดกลุ่ม';
                else if (pNum === 13) desc = 'Smart TV สื่อกิจกรรมบำบัด';
                else if (pNum === 24) desc = 'Uplink Core SFP';

                const borderCol = isPsychMapped ? '#4ade80' : (isConnected ? '#22c55e' : '#475569');
                const bgCol = isPsychMapped ? 'rgba(34,197,94,0.35)' : (isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)');
                return `
                  <div style="background:${bgCol};border:1.5px solid ${borderCol};border-radius:5px;padding:4px 2px;${isPsychMapped ? 'box-shadow:0 0 10px rgba(74,222,128,0.5);' : ''}">
                    <div style="color:${isPsychMapped ? '#86efac' : (isConnected ? '#4ade80' : '#64748b')};font-weight:700;">#${pNum}</div>
                    <div style="color:${isPsychMapped ? '#fef08a' : '#94a3b8'};font-size:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.12</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-admin') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (General Administration)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB99M8'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">16 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับห้องกลุ่มงานบริหารทั่วไป (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 15 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'PC สารบรรณ (PC-ADM-01)';
                else if (pNum === 2) desc = 'PC การเงิน (PC-ADM-02)';
                else if (pNum === 3) desc = 'PC พัสดุ e-GP (PC-ADM-03)';
                else if (pNum === 4) desc = 'PC บุคคล HRMS (PC-ADM-04)';
                else if (pNum === 5) desc = 'PC แผนงาน (PC-ADM-05)';
                else if (pNum === 6) desc = 'PC ยานพาหนะ (PC-ADM-06)';
                else if (pNum === 7) desc = 'PC ตรวจสอบภายใน (PC-ADM-07)';
                else if (pNum === 8) desc = 'โต๊ะทำงานธุรการสารบรรณ';
                else if (pNum === 9) desc = 'Laser Printer สารบรรณ';
                else if (pNum === 10) desc = 'Laser Printer การเงิน/เช็ค';
                else if (pNum === 11) desc = 'Scanner ความเร็วสูง e-Doc';
                else if (pNum === 12) desc = 'AP Wi-Fi กลุ่มงานบริหาร';
                else if (pNum === 13) desc = 'IP Phone สารบรรณกลาง';
                else if (pNum === 14) desc = 'IP Phone การเงิน/บัญชี';
                else if (pNum === 15) desc = 'CCTV ทางเดินหน้าห้องบริหาร';
                else if (pNum === 24) desc = 'Uplink Core SFP';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.13</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-rompho1') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (Rompho 3 - Floor 1)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB99R1'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">17 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <!-- Labor & Delivery Room (VLAN 40) Switch Port Table -->
          <div style="background:#022c22;border:1.5px solid #22c55e;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="background:#22c55e;color:#052e16;padding:2px 8px;border-radius:6px;font-weight:800;font-size:11px;">VLAN 40 • ACTIVE PORTS</span>
                <strong style="color:#86efac;font-size:13px;">กลุ่มคอมพิวเตอร์แผนกห้องคลอดและสูติกรรม (ตึกร่มโพธิ์ ชั้น 1)</strong>
              </div>
              <span style="font-size:11px;color:#a7f3d0;font-weight:600;">⚡ 1000 Mbps Full Duplex (Links Up 🟢)</span>
            </div>
            
            <div style="display:grid;grid-template-columns:1fr;gap:8px;font-size:11px;">
              <div style="background:rgba(0,0,0,0.35);padding:8px 10px;border-radius:6px;border:1px solid #166534;">
                <div style="display:flex;justify-content:space-between;color:#86efac;font-weight:700;margin-bottom:3px;">
                  <span>🔌 Port 1: โต๊ะคอมห้องคลอด 1 (เคาน์เตอร์สูติกรรม)</span>
                  <span style="color:#fef08a;">LR-PC</span>
                </div>
                <div style="color:#cbd5e1;display:flex;flex-wrap:wrap;gap:14px;">
                  <div>IP: <strong style="color:#38bdf8;">10.10.40.30</strong></div>
                  <div>MAC: <strong style="color:#fbbf24;font-family:monospace;">3C:52:82:7D:6E:19</strong></div>
                  <div>เต้ารับ: <strong style="color:#f8fafc;">ROM1-LR-01</strong></div>
                  <div>ระบบ: <strong style="color:#a7f3d0;">HOSxP Delivery Module, แจ้งเกิด e-Birth</strong></div>
                </div>
              </div>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับตึกร่มโพธิ์ ชั้น 1 (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isRomphoMapped = (pNum === 1);
                const isConnected = pNum <= 16 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'LR-PC (ห้องคลอด)';
                else if (pNum === 2) desc = 'PC พัฒนาการเด็ก (PC-DEV-01)';
                else if (pNum === 3) desc = 'PC ระบาดวิทยา (PC-EPI-01)';
                else if (pNum === 4) desc = 'จอ GIS Dashboard 506';
                else if (pNum === 5) desc = 'Nurse Call ห้องคลอด Master';
                else if (pNum === 6) desc = 'Nurse Call ห้องพักคลอด Gateway';
                else if (pNum === 7) desc = 'OR Delivery 1 Monitor';
                else if (pNum === 8) desc = 'Baby Incubator Telemetry';
                else if (pNum === 9) desc = 'Printer สูติบัตร/แจ้งเกิด';
                else if (pNum === 10) desc = 'Printer เวชระเบียนสูติ';
                else if (pNum === 11) desc = 'AP Wi-Fi แผนกห้องคลอด';
                else if (pNum === 12) desc = 'AP Wi-Fi ทางเดินหน้าอาคาร';
                else if (pNum === 13) desc = 'IP Phone เคาน์เตอร์คลอด';
                else if (pNum === 14) desc = 'IP Phone ห้องพักแพทย์';
                else if (pNum === 15) desc = 'CCTV ทางเดินหน้าห้องคลอด';
                else if (pNum === 16) desc = 'CCTV ประตูเข้า-ออกอาคาร';
                else if (pNum === 24) desc = 'Uplink Core SFP';

                const borderCol = isRomphoMapped ? '#4ade80' : (isConnected ? '#22c55e' : '#475569');
                const bgCol = isRomphoMapped ? 'rgba(34,197,94,0.35)' : (isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)');
                return `
                  <div style="background:${bgCol};border:1.5px solid ${borderCol};border-radius:5px;padding:4px 2px;${isRomphoMapped ? 'box-shadow:0 0 10px rgba(74,222,128,0.5);' : ''}">
                    <div style="color:${isRomphoMapped ? '#86efac' : (isConnected ? '#4ade80' : '#64748b')};font-weight:700;">#${pNum}</div>
                    <div style="color:${isRomphoMapped ? '#fef08a' : '#94a3b8'};font-size:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.10</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (d.id === 'ksp-sw-kitchen') {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">ARUBA / HPE SWITCH</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.ip}) — จุดติดตั้ง: ${d.location}</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 24 Ports Managed Switch (Nutrition & Kitchen)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Serial Number (S/N)</small>
              <div style="font-size:14px;font-weight:700;color:#38bdf8;font-family:monospace;">${d.serial || 'CN32LB99K7'}</div>
              <small style="color:#64748b;">HPE Hardware Tag</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:14px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Active Ports</small>
              <div style="font-size:14px;font-weight:700;color:#f59e0b;">12 / 24 Ports</div>
              <small style="color:#64748b;">1 Gbps Full-Duplex</small>
            </div>
            <div style="background:#0f172a;padding:10px;border-radius:8px;">
              <small style="color:#94a3b8;">Uplink to Core</small>
              <div style="font-size:14px;font-weight:700;color:#a855f7;">Port 24 (Fiber SFP)</div>
              <small style="color:#64748b;">→ Cisco SG250 Core</small>
            </div>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:12px;margin-bottom:12px;">
            <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">🔌 แผงพอร์ตสวิตช์ฮับโรงครัวและโภชนาการ (Switch Port Matrix 1–24):</div>
            <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;font-size:10px;text-align:center;">
              ${Array.from({length: 24}, (_, i) => {
                const pNum = i + 1;
                const isConnected = pNum <= 11 || pNum === 24;
                let desc = `Port ${pNum}`;
                if (pNum === 1) desc = 'PC หัวหน้าโรงครัว (PC-KIT-02)';
                else if (pNum === 2) desc = 'PC เจ้าหน้าที่โรงครัว (PC-KIT-01)';
                else if (pNum === 3) desc = 'Printer ใบสั่งอาหารผู้ป่วย';
                else if (pNum === 4) desc = 'Printer ฉลากอาหารเฉพาะโรค';
                else if (pNum === 5) desc = 'ระบบตู้แช่วัตถุดิบ IoT Temp';
                else if (pNum === 6) desc = 'เครื่องชั่งดิจิทัลโภชนาการ';
                else if (pNum === 7) desc = 'AP Wi-Fi อาคารโรงครัว';
                else if (pNum === 8) desc = 'IP Phone ห้องหัวหน้าโรงครัว';
                else if (pNum === 9) desc = 'IP Phone โถงประกอบอาหาร';
                else if (pNum === 10) desc = 'CCTV พื้นที่ทำอาหารกลาง';
                else if (pNum === 11) desc = 'CCTV คลังวัตถุดิบ/ของแห้ง';
                else if (pNum === 24) desc = 'Uplink Core SFP';
                return `
                  <div style="background:${isConnected ? 'rgba(34,197,94,0.15)' : 'rgba(51,65,85,0.4)'};border:1px solid ${isConnected ? '#22c55e' : '#475569'};border-radius:5px;padding:4px 2px;">
                    <div style="color:${isConnected ? '#4ade80' : '#64748b'};font-weight:700;">#${pNum}</div>
                    <div style="color:#94a3b8;font-size:8.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${desc}">${desc}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">พารามิเตอร์การเข้าสู่ระบบ Switch Management Web GUI:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP: <strong style="color:#38bdf8;">10.10.100.15</strong></div>
              <div>Username: <strong style="color:#f8fafc;">admin</strong></div>
              <div>Password: <strong style="color:#f8fafc;">ksp@12345</strong></div>
            </div>
          </div>
        </div>
      `;
    } else {
      contentHtml = `
        <div style="background:#182234;border:1px solid #334155;border-radius:10px;padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:6px;font-weight:700;font-size:12px;">${d.typeName.toUpperCase()}</span>
              <strong style="font-size:15px;color:#f8fafc;">${d.name} (${d.model})</strong>
            </div>
            <span class="chip" style="background:#22c55e;color:#052e16;">🟢 Status: Operational</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:14px;">
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Location / จุดติดตั้ง</small>
              <div style="font-size:16px;font-weight:700;color:#38bdf8;">${d.location}</div>
              <small style="color:#64748b;">Central Hospital Rack</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">System Uptime</small>
              <div style="font-size:16px;font-weight:700;color:#22c55e;">${d.uptime}</div>
              <small style="color:#64748b;">Ping latency ${d.ping}</small>
            </div>
            <div style="background:#0f172a;padding:12px;border-radius:8px;">
              <small style="color:#94a3b8;">Power & Health</small>
              <div style="font-size:16px;font-weight:700;color:#f59e0b;">Normal (OK)</div>
              <small style="color:#64748b;">${d.power}</small>
            </div>
          </div>

          <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:12.5px;">
            <div style="color:#94a3b8;margin-bottom:6px;">ข้อมูลเชื่อมต่อสำหรับเข้าสู่ระบบ:</div>
            <div style="display:flex;gap:20px;color:#f8fafc;">
              <div>IP / URL: <strong style="color:#38bdf8;">${d.ip}</strong></div>
              <div>Username: <strong style="color:#f8fafc;">${d.username}</strong></div>
              <div>Password: <strong style="color:#f8fafc;">${d.password}</strong></div>
            </div>
          </div>
        </div>
      `;
    }

    bodyEl.innerHTML = contentHtml;
    modal.classList.remove('hidden');
  }
  window.showSimulatedConsole = showSimulatedConsole;

  const csCloseBtn = document.getElementById('cs-close-btn');
  if (csCloseBtn) {
    csCloseBtn.onclick = () => {
      const modal = document.getElementById('server-console-modal');
      if (modal) modal.classList.add('hidden');
    };
  }

  // --- Selection & Info Card ---
  function selectBuilding(b) {
    state.selectedBuildingId = b.id;
    state.currentBuilding = b;

    // Highlight Pin
    pinObjects.forEach((p, id) => {
      if (id === b.id) p.el.classList.add('selected');
      else p.el.classList.remove('selected');
    });

    // Populate Info Panel
    const cat = K.CATEGORIES[b.cat] || { label: 'ทั่วไป', color: '#2563eb' };
    const infoCard = document.getElementById('info');
    document.getElementById('info-icon').innerText = b.icon || '🏥';
    document.getElementById('info-icon').style.background = cat.color + '25';
    document.getElementById('info-name').innerText = b.name;
    const catChip = document.getElementById('info-cat');
    catChip.innerText = cat.label;
    catChip.style.backgroundColor = cat.color;
    document.getElementById('info-desc').innerText = b.desc || '-';

    // Meta Specs
    const metaEl = document.getElementById('info-meta');
    metaEl.innerHTML = `
      <div><small>ขนาดอาคาร</small><strong>${b.w} × ${b.d} ม.</strong></div>
      <div><small>ความสูง</small><strong>${b.h ? b.h + ' ม.' : 'ชั้นเดียว'}</strong></div>
    `;

    // Parking slot stats if parking
    if (b.type === 'parking') {
      const stats = K.Interiors.stats(b);
      if (stats) {
        metaEl.innerHTML += `
          <div><small>รถที่จอดอยู่</small><strong class="text-emerald-600">${stats.parked} คัน</strong></div>
          <div><small>ช่องจอดทั้งหมด</small><strong>${stats.total} ช่อง</strong></div>
        `;
      }
    }

    // Enter Interior Button
    const btnEnter = document.getElementById('btn-enter');
    if (b.interior) {
      btnEnter.classList.remove('hidden');
      btnEnter.onclick = () => enterInterior(b);
    } else {
      btnEnter.classList.add('hidden');
    }

    // Zoom Button
    document.getElementById('btn-zoom').onclick = () => zoomToBuilding(b);

    infoCard.classList.remove('hidden');
    renderSidebarList();
  }

  function closeInfo() {
    state.selectedBuildingId = null;
    document.getElementById('info').classList.add('hidden');
    pinObjects.forEach(p => p.el.classList.remove('selected'));
    renderSidebarList();
  }

  document.getElementById('info-close').onclick = closeInfo;

  function zoomToBuilding(b) {
    const pos = toWorld(b.px, b.py);
    const targetY = (b.h || 4) / 2;
    gsap.to(controls.target, {
      x: pos.x, y: targetY, z: pos.z,
      duration: 1.2, ease: 'power2.out'
    });
    gsap.to(camera.position, {
      x: pos.x + 24, y: targetY + 22, z: pos.z + 28,
      duration: 1.2, ease: 'power2.out'
    });
  }

  // --- Interior View Mode ---
  let activeInteriorData = null;

  function clearInteriorScene() {
    interiorGroup.traverse(child => {
      if (child.isCSS2DObject && child.element && child.element.parentNode) {
        child.element.parentNode.removeChild(child.element);
      }
    });
    interiorGroup.clear();
  }

  function enterInterior(b, keepCamera = false) {
    const data = K.Interiors.build(b);
    if (!data) return;

    state.mode = 'interior';
    state.currentBuilding = b;
    activeInteriorData = data;

    document.body.classList.add('mode-interior');

    // Performance: Disable sun shadow pass while inside interior rooms for smooth 60fps
    sunLight.castShadow = false;

    // Switch Visibility
    exteriorGroup.visible = false;
    pinObjects.forEach(p => { p.obj.visible = false; if (p.obj.element) p.obj.element.style.display = 'none'; });
    clearInteriorScene();
    interiorGroup.add(data.group);
    interiorGroup.visible = true;

    // Dynamic PC Screen Mesh Coloring (Online: Green / Offline: Red / Deadlock: Pulsing Red)
    if (data.group) {
      data.group.traverse(function(obj) {
        if (obj.isMesh && obj.userData && obj.userData.pcInfo) {
          var pc = obj.userData.pcInfo;
          var isOnline = K.isPcOnline ? K.isPcOnline(pc) : true;
          var isDl = (K.getDeadlock ? (K.getDeadlock(pc.ip) || K.getDeadlock(pc.code)) : null);

          if (obj.material) {
            if (!obj.userData._baseMat) {
              obj.userData._baseMat = obj.material;
              obj.material = obj.material.clone();
            }
            if (isDl) {
              if (obj.material.emissive) {
                obj.material.emissive.setHex(0xdc2626);
                obj.material.emissiveIntensity = 0.85;
              }
              if (obj.material.color && obj.material.color.getHex() !== 0x0f172a && obj.material.color.getHex() !== 0x1e293b && obj.material.color.getHex() !== 0x334155) {
                obj.material.color.setHex(0xb91c1c);
              }
            } else if (!isOnline) {
              if (obj.material.emissive) {
                obj.material.emissive.setHex(0xef4444);
                obj.material.emissiveIntensity = 0.35;
              }
              if (obj.material.color && obj.material.color.getHex() !== 0x0f172a && obj.material.color.getHex() !== 0x1e293b && obj.material.color.getHex() !== 0x334155) {
                obj.material.color.setHex(0x991b1b);
              }
            } else {
              if (obj.material.emissive) {
                obj.material.emissive.setHex(0x22c55e);
                obj.material.emissiveIntensity = 0.55;
              }
              if (obj.material.color && obj.material.color.getHex() !== 0x0f172a && obj.material.color.getHex() !== 0x1e293b && obj.material.color.getHex() !== 0x334155) {
                obj.material.color.setHex(0x16a34a);
              }
            }
          }
        }
      });
    }

    // Interior Labels (CSS2D)
    data.labels.forEach(l => {
      const labelDiv = document.createElement('div');
      labelDiv.className = l.cls || 'int-label';
      labelDiv.innerText = l.text;

      // Deadlock Tag Check
      const dl = (l.pcInfo && K.getDeadlock) ? (K.getDeadlock(l.pcInfo.ip) || K.getDeadlock(l.pcInfo.code)) : null;
      if (dl) {
        labelDiv.className += ' deadlock';
        labelDiv.innerHTML = `⚠️ <strong>DEADLOCK</strong> • ${l.text}`;
        labelDiv.title = `⚠️ เครื่องนี้ติด Database Deadlock (${dl.table})! คลิกเพื่อดูรายละเอียดและสั่ง Kill Thread`;
        labelDiv.onclick = (e) => {
          e.stopPropagation();
          showPcModal(l.pcInfo);
        };
      } else if (l.pcInfo) {
        labelDiv._pcInfo = l.pcInfo;
        const cleanName = l.text.replace(/^[🖥️🖳🏧⚡\s]+/, '');
        labelDiv._baseText = cleanName;
        const isLan = K.isLanConnected ? K.isLanConnected(l.pcInfo) : true;
        const isOnline = K.isPcOnline ? K.isPcOnline(l.pcInfo) : true;
        if (isOnline) {
          labelDiv.className += ' pc-online';
          labelDiv.innerHTML = `🟢 🖥️ ${cleanName}`;
          labelDiv.title = `🟢 เปิดใช้งานและต่อสาย LAN เรียบร้อย (Online / Link Up) - คลิกเพื่อดูรายละเอียดสเปก`;
        } else if (!isLan) {
          labelDiv.className += ' pc-offline pc-lan-down';
          labelDiv.innerHTML = `🔴 🖥️ ${cleanName} <span class="pc-off-badge">ไม่ได้ต่อ LAN</span>`;
          labelDiv.title = `🔴 ไม่ได้เชื่อมต่อสาย LAN (Link Down) - คลิกเพื่อดูพอร์ตสวิตช์และสเปก`;
        } else {
          labelDiv.className += ' pc-offline';
          labelDiv.innerHTML = `🔴 🖥️ ${cleanName} <span class="pc-off-badge">ปิดใช้งาน</span>`;
          labelDiv.title = `🔴 ไม่ได้เปิดใช้งาน (Offline) - คลิกเพื่อดูรายละเอียดสเปก`;
        }
        labelDiv.onclick = (e) => {
          e.stopPropagation();
          showPcModal(l.pcInfo);
        };
      } else if (l.serverId) {
        labelDiv.title = 'คลิกเพื่อตรวจสอบสถานะ & เข้าสู่ระบบ';
        labelDiv.onclick = (e) => {
          e.stopPropagation();
          openServerModal(l.serverId);
        };
      } else if (l.toggleId) {
        const isServerToggle = l.toggleId === 'open-server-dashboard' || l.toggleId === 'opd-server';
        labelDiv.title = isServerToggle ? 'คลิกเพื่อเปิดระบบตรวจสอบสถานะเครื่องแม่ข่าย & เข้าสู่ระบบ' : 'คลิกเพื่อสลับสถานะ ว่าง / ไม่ว่าง';
        labelDiv.onclick = (e) => {
          e.stopPropagation();
          if (isServerToggle) {
            openServerModal();
            return;
          }
          if (K.Interiors.toggleStatus && K.Interiors.toggleStatus(l.toggleId)) {
            enterInterior(b, true);
          }
        };
      }
      const labelObj = new THREE.CSS2DObject(labelDiv);
      labelObj.position.copy(l.pos);
      labelObj.visible = state.intLabelsVisible;
      if (!state.intLabelsVisible) labelDiv.style.display = 'none';
      interiorGroup.add(labelObj);
    });

    // Populate Interior UI
    document.getElementById('int-title').innerText = data.title;
    document.getElementById('int-sub').innerText = data.sub;
    const listEl = document.getElementById('int-list');
    listEl.innerHTML = '';
    data.items.forEach(it => {
      const li = document.createElement('li');
      let icon = '📌';
      let title = '';
      let status = '';
      let toggleId = null;
      let badgeCls = '';
      let pcInfo = null;

      if (Array.isArray(it)) {
        icon = it[0] || '📌';
        title = it[1] || '';
        status = it[2] || '';
        toggleId = it[3] || null;
        badgeCls = it[4] || '';
        pcInfo = it[5] || null;
      } else if (typeof it === 'object' && it !== null) {
        icon = it.icon || (it.name && it.name.includes('คอม') ? '🖥️' : (it.name && it.name.includes('ห้อง') ? '🚪' : '📌'));
        title = it.name || it.title || '';
        status = it.status || '';
        toggleId = it.toggleId || it.id || null;
        badgeCls = it.badgeCls || (status.includes('🔴') || status.includes('ไม่ว่าง') || status.includes('ตรวจ') || status.includes('ประชุม') ? 'busy' : 'free');
        pcInfo = it.pcInfo || null;
      }

      // Deadlock & PC Power & LAN Status in Interior Item List
      const dl = (pcInfo && K.getDeadlock) ? (K.getDeadlock(pcInfo.ip) || K.getDeadlock(pcInfo.code)) : null;
      if (dl) {
        badgeCls = 'deadlock';
        status = `⚠️ Deadlock (${dl.table || 'DB Lock'})`;
      } else if (pcInfo) {
        const isLan = K.isLanConnected ? K.isLanConnected(pcInfo) : true;
        const isOnline = K.isPcOnline ? K.isPcOnline(pcInfo) : true;
        if (isOnline) {
          badgeCls = 'online';
          status = '🟢 เปิดใช้งาน';
        } else if (!isLan) {
          badgeCls = 'offline';
          status = '🔴 ไม่ได้ต่อ LAN';
        } else {
          badgeCls = 'offline';
          status = '🔴 ไม่ได้เปิดใช้งาน';
        }
      }

      if (toggleId) {
        li.className = 'clickable';
        const isServerToggle = toggleId === 'open-server-dashboard' || toggleId === 'opd-server' || toggleId.startsWith('server-');
        li.title = isServerToggle ? 'คลิกเพื่อเปิดระบบตรวจสอบสถานะเครื่องแม่ข่าย & เข้าสู่ระบบ' : 'คลิกเพื่อสลับสถานะ ว่าง / ไม่ว่าง';
        li.onclick = () => {
          if (isServerToggle) {
            const sId = toggleId.startsWith('server-') ? toggleId.replace('server-', '') : null;
            openServerModal(sId);
            return;
          }
          if (K.Interiors.toggleStatus && K.Interiors.toggleStatus(toggleId)) {
            enterInterior(b, true);
          }
        };
      } else if (pcInfo) {
        li._pcInfo = pcInfo;
        li.className = 'clickable';
        li.title = 'คลิกเพื่อดูรายละเอียดสเปกคอมพิวเตอร์';
        li.onclick = () => {
          showPcModal(pcInfo);
        };
      }
      li.innerHTML = `<span class="e">${icon}</span><span class="t">${title}</span><span class="q ${badgeCls}">${status}</span>`;
      listEl.appendChild(li);
    });

    document.getElementById('interior-bar').classList.remove('hidden');
    document.getElementById('interior-items').classList.remove('hidden');

    // Floor Switcher UI (สำหรับอาคารหลายชั้น เช่น ตึกร่มโพธิ์ 3)
    const floorSelectorEl = document.getElementById('int-floor-selector');
    if (floorSelectorEl) {
      if (data.floors && data.floors.length > 1) {
        floorSelectorEl.innerHTML = '';
        data.floors.forEach(f => {
          const btn = document.createElement('button');
          btn.className = 'floor-btn' + (f.num === data.currentFloor ? ' active' : '');
          btn.innerText = f.label || `ชั้น ${f.num}`;
          btn.title = `คลิกเพื่อสลับไปยัง ${f.label || 'ชั้น ' + f.num}`;
          btn.onclick = () => {
            if (f.num !== data.currentFloor) {
              if (data.onSelectFloor) {
                data.onSelectFloor(f.num);
              }
              enterInterior(b, true);
            }
          };
          floorSelectorEl.appendChild(btn);
        });
        floorSelectorEl.classList.remove('hidden');
      } else {
        floorSelectorEl.innerHTML = '';
        floorSelectorEl.classList.add('hidden');
      }
    }

    if (window._kssRenderCustomAssets) window._kssRenderCustomAssets();

    if (!keepCamera) {
      controls.maxDistance = 80;
      controls.minDistance = 3;
      gsap.to(controls.target, {
        x: data.cam.target.x, y: data.cam.target.y, z: data.cam.target.z,
        duration: 1.0, ease: 'power2.inOut'
      });
      gsap.to(camera.position, {
        x: data.cam.pos.x, y: data.cam.pos.y, z: data.cam.pos.z,
        duration: 1.0, ease: 'power2.inOut'
      });
    }
  }

  function exitInterior() {
    state.mode = 'exterior';
    document.body.classList.remove('mode-interior');
    closePcModal();

    // Restore sun shadow in exterior mode
    sunLight.castShadow = true;

    interiorGroup.visible = false;
    clearInteriorScene();
    exteriorGroup.visible = true;
    pinObjects.forEach(p => { p.obj.visible = true; if (p.obj.element) p.obj.element.style.display = ''; });

    document.getElementById('interior-bar').classList.add('hidden');
    document.getElementById('interior-items').classList.add('hidden');
    const floorSelectorEl = document.getElementById('int-floor-selector');
    if (floorSelectorEl) floorSelectorEl.classList.add('hidden');
    if (window._kssRenderCustomAssets) window._kssRenderCustomAssets();

    controls.maxDistance = 250;
    controls.minDistance = 10;

    if (state.currentBuilding) {
      zoomToBuilding(state.currentBuilding);
    } else {
      resetCameraIso();
    }
  }

  document.getElementById('btn-back').onclick = exitInterior;

  // --- UI Sidebar & Filters ---
  function initSidebar() {
    // Categories Legend
    const legendEl = document.getElementById('legend');
    const allBtn = document.createElement('button');
    allBtn.className = 'active';
    allBtn.innerText = 'ทั้งหมด';
    allBtn.onclick = () => filterCategory('all', allBtn);
    legendEl.appendChild(allBtn);

    Object.entries(K.CATEGORIES).forEach(([catKey, catVal]) => {
      const btn = document.createElement('button');
      btn.innerHTML = `<span class="dot" style="background:${catVal.color}"></span>${catVal.label}`;
      btn.onclick = () => filterCategory(catKey, btn);
      legendEl.appendChild(btn);
    });

    // Search Input
    document.getElementById('search').oninput = (e) => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      renderSidebarList();
    };

    renderSidebarList();
  }

  function filterCategory(catKey, btn) {
    state.filterCategory = catKey;
    document.querySelectorAll('#legend button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderSidebarList();
  }

  function renderSidebarList() {
    const listEl = document.getElementById('list');
    listEl.innerHTML = '';

    const filtered = K.BUILDINGS.filter(b => {
      const matchCat = state.filterCategory === 'all' || b.cat === state.filterCategory;
      const matchSearch = !state.searchQuery || 
        b.name.toLowerCase().includes(state.searchQuery) ||
        (b.desc && b.desc.toLowerCase().includes(state.searchQuery));
      return matchCat && matchSearch;
    });

    filtered.forEach(b => {
      const cat = K.CATEGORIES[b.cat] || { color: '#2563eb' };
      const item = document.createElement('div');
      item.className = 'item' + (b.id === state.selectedBuildingId ? ' selected' : '');
      item.innerHTML = `
        <div class="ic" style="background:${cat.color}20">${b.icon || '🏥'}</div>
        <div class="nm">
          <strong>${b.name}</strong>
          <small>${b.interior ? '🔍 สามารถคลิกดูภายในได้' : `${b.w}×${b.d} ม.`}</small>
        </div>
      `;
      item.onclick = () => {
        selectBuilding(b);
        zoomToBuilding(b);
      };
      listEl.appendChild(item);
    });
  }

  // --- Camera Controls & Toolbar Buttons ---
  function resetCameraIso() {
    gsap.to(controls.target, { x: defaultCam.target.x, y: defaultCam.target.y, z: defaultCam.target.z, duration: 1 });
    gsap.to(camera.position, { x: defaultCam.pos.x, y: defaultCam.pos.y, z: defaultCam.pos.z, duration: 1.2 });
    setActiveButton('btn-iso');
  }

  function viewTopDown() {
    gsap.to(controls.target, { x: 0, y: 0, z: 2, duration: 1 });
    gsap.to(camera.position, { x: 0.01, y: 162, z: 2.1, duration: 1.2 });
    setActiveButton('btn-top');
  }

  function rotateCameraStep(angleRad) {
    const offset = camera.position.clone().sub(controls.target);
    const radius = Math.hypot(offset.x, offset.z);
    const currAngle = Math.atan2(offset.z, offset.x);
    const newAngle = currAngle + angleRad;
    const newX = controls.target.x + radius * Math.cos(newAngle);
    const newZ = controls.target.z + radius * Math.sin(newAngle);

    gsap.to(camera.position, {
      x: newX, z: newZ, duration: 0.8, ease: 'power2.out'
    });
  }

  function setActiveButton(id) {
    document.querySelectorAll('#toolbar button').forEach(b => {
      if (b.id === 'btn-iso' || b.id === 'btn-top') b.classList.remove('active');
    });
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  document.getElementById('btn-iso').onclick = resetCameraIso;
  document.getElementById('btn-top').onclick = viewTopDown;
  document.getElementById('btn-rot-left').onclick = () => rotateCameraStep(Math.PI / 4);
  document.getElementById('btn-rot-right').onclick = () => rotateCameraStep(-Math.PI / 4);

  // Auto Rotate
  const btnAuto = document.getElementById('btn-auto');
  btnAuto.onclick = () => {
    state.autoRotate = !state.autoRotate;
    controls.autoRotate = state.autoRotate;
    controls.autoRotateSpeed = 1.6;
    btnAuto.classList.toggle('active', state.autoRotate);
  };

  // Toggle Pins
  const btnPins = document.getElementById('btn-pins');
  btnPins.onclick = () => {
    state.pinsVisible = !state.pinsVisible;
    btnPins.classList.toggle('active', state.pinsVisible);
    const layer = document.querySelector('.label-layer');
    if (layer) layer.style.display = state.pinsVisible ? 'block' : 'none';
  };

  // Toggle Interior Labels / Icons
  function applyIntLabelsVisibility() {
    interiorGroup.traverse(child => {
      if (child.isCSS2DObject && child.element && child.element.classList.contains('int-label')) {
        child.visible = state.intLabelsVisible;
        child.element.style.display = state.intLabelsVisible ? '' : 'none';
      }
    });
    if (window._kssCustomAssetGroup) {
      window._kssCustomAssetGroup.traverse(child => {
        if (child.isCSS2DObject && child.element && child.element.classList.contains('int-label')) {
          child.visible = state.intLabelsVisible;
          child.element.style.display = state.intLabelsVisible ? '' : 'none';
        }
      });
    }
    const btnIntLabels = document.getElementById('btn-toggle-int-labels');
    if (btnIntLabels) {
      btnIntLabels.classList.toggle('active', state.intLabelsVisible);
      btnIntLabels.innerText = state.intLabelsVisible ? '🏷️ ซ่อนป้าย/ไอคอน' : '🏷️ แสดงป้าย/ไอคอน';
    }
  }
  const btnToggleIntLabels = document.getElementById('btn-toggle-int-labels');
  if (btnToggleIntLabels) {
    btnToggleIntLabels.onclick = () => {
      state.intLabelsVisible = !state.intLabelsVisible;
      applyIntLabelsVisibility();
    };
  }

  // Deadlock Toolbar Button Handler & Global Event Listener
  const btnDlAlert = document.getElementById('btn-deadlock-alert');
  if (btnDlAlert) {
    btnDlAlert.onclick = () => {
      const list = (K.getAllDeadlocks ? K.getAllDeadlocks() : []);
      if (list.length > 0) {
        inspectDeadlockedPc(list[0]);
      } else {
        showToast('✓ ไม่พบรายการ Deadlock ในระบบ');
      }
    };
  }

  // PC & LAN Link Status Toolbar Button
  const btnPcStatus = document.getElementById('btn-pc-status');
  if (btnPcStatus) {
    btnPcStatus.onclick = () => {
      const offEntries = K.OFFLINE_PCS || {};
      const lanOffEntries = K.LAN_DISCONNECTED_PCS || {};
      const offNames = [];
      for (const k in offEntries) {
        if (!K.isPcOnline(k)) offNames.push(k);
      }
      for (const k in lanOffEntries) {
        if (!K.isPcOnline(k) && !offNames.includes(k)) offNames.push(k);
      }
      showToast(`🔌 ตรวจสอบสถานะ LAN & Power: เครื่องเปิดและต่อ LAN 🟢 ออนไลน์ (พบเครื่องไม่ได้เชื่อมต่อ LAN/ปิดเครื่อง 🔴 ${offNames.length} เครื่อง: ${offNames.slice(0, 4).join(', ')}...)`);
    };
  }

  window.addEventListener('kss-pc-power-change', () => {
    refreshCurrentInteriorIfActive();
  });

  window.addEventListener('kss-lan-change', () => {
    refreshCurrentInteriorIfActive();
  });

  window.addEventListener('kss-deadlock-change', () => {
    updateDeadlockStatusEverywhere();
    refreshCurrentInteriorIfActive();
  });


  // Initial check for active deadlocks on load
  updateDeadlockStatusEverywhere();

  // ===== GitHub Auto-Update Button Logic (สีแดง = ปัจจุบัน, สีเขียว = อัปเดต) =====
  const btnGitUpdate = document.getElementById('btn-git-update');
  const gitIcon = document.getElementById('git-status-icon');
  const gitText = document.getElementById('git-status-text');
  let currentGitState = { hasUpdate: false, localCommit: '', remoteCommit: '' };

  async function checkGitUpdateStatus(isManual = false) {
    if (!btnGitUpdate) return;
    try {
      const res = await fetch('/api/git-status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      currentGitState = data;

      if (data.hasUpdate) {
        // สีเขียว: มีอัปเดตใหม่
        btnGitUpdate.className = 'git-update-btn status-has-update';
        if (gitIcon) gitIcon.innerText = '🟢';
        if (gitText) gitText.innerText = `อัปเดต (${data.remoteCommit})`;
        btnGitUpdate.title = `มีเวอร์ชันใหม่บน GitHub (${data.localCommit} ➜ ${data.remoteCommit})\nคลิกเพื่อดึงข้อมูลและอัปเดตระบบทันที`;
        if (isManual) {
          showToast(`🟢 พบเวอร์ชันใหม่บน GitHub: ${data.remoteCommit}`);
        }
      } else {
        // สีแดง: เวอร์ชันปัจจุบัน
        btnGitUpdate.className = 'git-update-btn status-current';
        if (gitIcon) gitIcon.innerText = '🔴';
        if (gitText) gitText.innerText = `ปัจจุบัน (${data.localCommit})`;
        btnGitUpdate.title = `ระบบเป็นเวอร์ชันปัจจุบันแล้ว (${data.localCommit})\n${data.localMsg || ''}\nคลิกเพื่อตรวจสอบการอัปเดตจาก GitHub ซ้ำ`;
        if (isManual) {
          showToast(`🔴 ระบบเป็นเวอร์ชันปัจจุบันแล้ว (${data.localCommit})`);
        }
      }
    } catch (e) {
      console.warn('Git status check skipped:', e.message);
    }
  }

  async function triggerGitUpdate() {
    if (!btnGitUpdate) return;
    if (!currentGitState.hasUpdate) {
      showToast('🔍 กำลังตรวจสอบการเปลี่ยนแปลงบน GitHub...');
      await checkGitUpdateStatus(true);
      return;
    }

    const confirmUpdate = confirm(
      `พบการเปลี่ยนแปลงบน GitHub!\n\n` +
      `เวอร์ชันปัจจุบัน: ${currentGitState.localCommit}\n` +
      `เวอร์ชันใหม่: ${currentGitState.remoteCommit}\n\n` +
      `ต้องการอัปเดตโปรแกรมที่ Server เดี๋ยวนี้หรือไม่?`
    );

    if (!confirmUpdate) return;

    btnGitUpdate.className = 'git-update-btn status-updating';
    if (gitIcon) gitIcon.innerText = '⏳';
    if (gitText) gitText.innerText = 'กำลังอัปเดต...';
    btnGitUpdate.disabled = true;
    showToast('🚀 กำลังดึงโค้ดล่าสุดจาก GitHub และอัปเดตระบบ...');

    try {
      const res = await fetch('/api/git-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (data.success) {
        showToast('✓ อัปเดตโปรแกรมที่ Server สำเร็จแล้ว! กำลังรีโหลดใน 3 วินาที...');
        setTimeout(() => {
          window.location.reload(true);
        }, 3000);
      } else {
        alert('เกิดข้อผิดพลาดในการอัปเดต: ' + (data.error || 'Unknown error'));
        checkGitUpdateStatus();
      }
    } catch (err) {
      showToast('⚠️ เซิร์ฟเวอร์กำลังรีสตาร์ท... กำลังรีโหลดหน้าจอใหม่ใน 4 วินาที');
      setTimeout(() => {
        window.location.reload(true);
      }, 4000);
    } finally {
      btnGitUpdate.disabled = false;
    }
  }

  if (btnGitUpdate) {
    btnGitUpdate.onclick = () => triggerGitUpdate();
    checkGitUpdateStatus();
    // ตรวจสอบ GitHub อัตโนมัติทุกๆ 30 วินาที
    setInterval(() => checkGitUpdateStatus(), 30000);
  }

  // --- Animation Loop ---
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const elapsed = clock.getElapsedTime();

    controls.update();

    // Thai flag waving animation (only in exterior mode to maximize frame rate)
    if (state.mode === 'exterior' && flagAnimationObj && flagAnimationObj.userData.base) {
      const posAttr = flagAnimationObj.geometry.attributes.position;
      const base = flagAnimationObj.userData.base;
      for (let i = 0; i < posAttr.count; i++) {
        const x = base[i * 3];
        // Wave increases towards edge
        const wave = Math.sin(elapsed * 4.5 + x * 2.5) * 0.14 * (x / 3);
        posAttr.setZ(i, wave);
      }
      posAttr.needsUpdate = true;
    }

    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  // --- Resize Handler ---
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
  });

  // --- Initialize App ---
  initExterior();
  initSidebar();
  animate();

  // --- Live Network & IP Auto-Sync Engine ---
  async function syncLiveNetworkData(silent = true) {
    try {
      const res = await fetch(`hosxp_data.json?v=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && K.syncLiveHosxpData) {
        const updated = K.syncLiveHosxpData(data);
        if (typeof refreshInteriorPcStatus === 'function') {
          refreshInteriorPcStatus();
        }
        if (updated > 0 && !silent && typeof showToast === 'function') {
          showToast(`🔄 ซิงก์ IP และสถานะเครื่องคอมพิวเตอร์ล่าสุดแล้ว (${updated} เครื่อง)`);
        }
        // Update currently open PC modal if active
        if (currentPcObject && typeof showPcModal === 'function') {
          const matched = (K.resolvePc ? K.resolvePc(currentPcObject) : null) ||
                          (currentPcObject.hostname && K.getPcByHostname ? K.getPcByHostname(currentPcObject.hostname) : null) ||
                          (currentPcObject.mac && K.getPcByMac ? K.getPcByMac(currentPcObject.mac) : null);
          if (matched && matched.currentIp && matched.currentIp !== currentPcIp) {
            currentPcObject.ip = matched.currentIp;
            showPcModal(currentPcObject);
          }
        }
      }
    } catch (err) {
      console.warn('Live IP Auto-Sync notice:', err.message);
    }
  }

  // Initial sync & periodic background sync every 30 seconds
  setTimeout(() => syncLiveNetworkData(true), 1200);
  setInterval(() => syncLiveNetworkData(false), 30000);

  // --- MOPH Provider ID Authentication Manager ---
  let currentMophUser = null;

  async function checkMophAuth() {
    const btnLogin = document.getElementById('btn-moph-login');
    const badge = document.getElementById('moph-user-badge');
    const userName = document.getElementById('moph-user-name');
    const userRole = document.getElementById('moph-user-role');

    try {
      const res = await fetch('/api/auth/moph/me');
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.authenticated && data.user) {
        currentMophUser = data.user;
        if (btnLogin) btnLogin.classList.add('hidden');
        if (badge) {
          badge.classList.remove('hidden');
          if (userName) userName.textContent = data.user.name || 'เจ้าหน้าที่';
          if (userRole) userRole.textContent = data.user.groupname || 'Provider ID';
        }
      } else {
        currentMophUser = null;
        if (btnLogin) btnLogin.classList.remove('hidden');
        if (badge) badge.classList.add('hidden');
      }
    } catch (e) {
      console.warn('[MOPH Auth Check Notice]', e);
    }
  }

  function setupMophModal() {
    const badge = document.getElementById('moph-user-badge');
    const modal = document.getElementById('moph-profile-modal');
    const btnClose1 = document.getElementById('btn-close-moph-modal');
    const btnClose2 = document.getElementById('btn-close-moph-modal-btn');
    const btnLogout = document.getElementById('btn-moph-logout');

    const fnClose = () => {
      if (modal) modal.classList.add('hidden');
    };

    if (badge) {
      badge.addEventListener('click', () => {
        if (!currentMophUser || !modal) return;
        const nameEl = document.getElementById('moph-modal-fullname');
        if (nameEl) nameEl.textContent = currentMophUser.name || '-';
        const grpEl = document.getElementById('moph-modal-group');
        if (grpEl) grpEl.textContent = currentMophUser.groupname || 'บุคลากรสาธารณสุข';
        const loginEl = document.getElementById('moph-modal-loginname');
        if (loginEl) loginEl.textContent = currentMophUser.loginname || '-';
        const licEl = document.getElementById('moph-modal-license');
        if (licEl) licEl.textContent = currentMophUser.doctorcode || currentMophUser.license_id || 'ไม่ระบุ';
        const deptEl = document.getElementById('moph-modal-dept');
        if (deptEl) deptEl.textContent = currentMophUser.department || 'โรงพยาบาลโคกศรีสุพรรณ';

        const verifiedEl = document.getElementById('moph-modal-verified');
        if (verifiedEl) {
          if (currentMophUser.verified_hosxp) {
            verifiedEl.innerHTML = '<span style="color:#16a34a; font-weight:700;">✓ ยืนยันตรงกับฐานข้อมูล HOSxP</span>';
          } else {
            verifiedEl.innerHTML = '<span style="color:#ea580c; font-weight:700;">⚠ Provider ID บัญชีกลาง</span>';
          }
        }

        const timeEl = document.getElementById('moph-modal-logintime');
        if (timeEl) {
          timeEl.textContent = currentMophUser.login_at ? new Date(currentMophUser.login_at).toLocaleString('th-TH') : '-';
        }

        modal.classList.remove('hidden');
      });
    }

    if (btnClose1) btnClose1.addEventListener('click', fnClose);
    if (btnClose2) btnClose2.addEventListener('click', fnClose);
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) fnClose();
      });
    }

    if (btnLogout) {
      btnLogout.addEventListener('click', async () => {
        if (!confirm('ยืนยันออกจากระบบ Provider ID หรือไม่?')) return;
        try {
          await fetch('/api/auth/moph/logout', { method: 'POST' });
        } catch (e) {}
        try {
          localStorage.removeItem('moph_user');
        } catch (e) {}
        window.location.reload();
      });
    }
  }

  // Run MOPH Auth initialization
  checkMophAuth();
  setupMophModal();

  // =========================================================================
  // Custom 3D Asset Placement & Persistence System (คลิกวาง แอร์/พัดลม/คอมพิวเตอร์ ฯลฯ)
  // =========================================================================
  const customAssetGroup = new THREE.Group();
  scene.add(customAssetGroup);
  window._kssCustomAssetGroup = customAssetGroup;

  let customAssetsList = [];
  const placementState = {
    active: false,
    type: 'aircon',
    rotY: 0,
    ghost: null,
    lastHit: null,
    pendingPos: null,
    editingAsset: null
  };

  function getActiveBuildingAndFloor() {
    if (state.mode === 'interior' && state.currentBuilding) {
      return {
        buildingId: state.currentBuilding.id,
        floor: (activeInteriorData && activeInteriorData.currentFloor) ? activeInteriorData.currentFloor : 1
      };
    }
    return { buildingId: 'exterior', floor: 1 };
  }

  function renderCustomAssets() {
    // ล้างโมเดลและป้าย Label เดิม
    customAssetGroup.traverse(child => {
      if (child.isCSS2DObject && child.element && child.element.parentNode) {
        child.element.parentNode.removeChild(child.element);
      }
    });
    while (customAssetGroup.children.length > 0) {
      customAssetGroup.remove(customAssetGroup.children[0]);
    }

    if (!K.CustomAssets) return;
    const ctx = getActiveBuildingAndFloor();

    customAssetsList.forEach(asset => {
      if (asset.buildingId !== ctx.buildingId) return;
      if (ctx.buildingId !== 'exterior' && Number(asset.floor || 1) !== Number(ctx.floor)) return;

      const mesh = K.CustomAssets.buildMesh(asset.assetType, false);
      mesh.position.set(asset.x, asset.y, asset.z);
      mesh.rotation.y = asset.rotY || 0;
      mesh.userData = { customAsset: asset };
      customAssetGroup.add(mesh);

      const typeMeta = K.CustomAssets.TYPES[asset.assetType] || { icon: '📦', name: 'อุปกรณ์' };
      const labelDiv = document.createElement('div');
      labelDiv.className = 'int-label custom-asset-tag';
      const titlePart = asset.brandModel || asset.assetCode || typeMeta.name;
      labelDiv.innerText = `${typeMeta.icon} ${titlePart}`;
      labelDiv.title = `สถานที่: ${asset.location || '-'} | รหัส: ${asset.assetCode || '-'} (คลิกเพื่อดู/แก้ไข)`;
      labelDiv.onclick = (ev) => {
        ev.stopPropagation();
        openCustomAssetModal(asset);
      };

      const labelObj = new THREE.CSS2DObject(labelDiv);
      labelObj.position.set(asset.x, asset.y + (asset.assetType === 'aircon' || asset.assetType === 'cctv' ? 0.35 : 0.95), asset.z);
      if (state.mode === 'interior') {
        labelObj.visible = state.intLabelsVisible;
        if (!state.intLabelsVisible) labelDiv.style.display = 'none';
      } else {
        labelObj.visible = state.pinsVisible;
        if (!state.pinsVisible) labelDiv.style.display = 'none';
      }
      customAssetGroup.add(labelObj);
    });
  }
  window._kssRenderCustomAssets = renderCustomAssets;

  async function fetchCustomAssets() {
    try {
      const res = await fetch('/api/custom-assets');
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.assets)) {
          customAssetsList = json.assets;
          renderCustomAssets();
        }
      }
    } catch (err) {
      console.warn('[Custom Assets] Fetch warning:', err.message);
    }
  }

  function updateGhostMesh() {
    if (placementState.ghost) {
      scene.remove(placementState.ghost);
      placementState.ghost = null;
    }
    if (placementState.active && K.CustomAssets) {
      placementState.ghost = K.CustomAssets.buildMesh(placementState.type, true);
      placementState.ghost.visible = false;
      scene.add(placementState.ghost);
    }
  }

  function setPlacementMode(active) {
    placementState.active = active;
    placementState.lastHit = null;
    const palette = document.getElementById('asset-palette');
    const btnExt = document.getElementById('btn-ext-place-asset');
    const btnInt = document.getElementById('btn-int-place-asset');
    if (palette) palette.classList.toggle('hidden', !active);
    if (btnExt) btnExt.classList.toggle('active', active);
    if (btnInt) btnInt.classList.toggle('active', active);
    document.body.classList.toggle('placement-active', active);
    document.body.style.cursor = active ? 'crosshair' : '';
    updateGhostMesh();
  }

  function raycastPlacementTarget(rc) {
    const targets = [];
    const root = state.mode === 'interior' ? interiorGroup : exteriorGroup;
    root.traverse(child => {
      if (!child.isMesh || !child.visible) return;
      if (child.material && child.material.transparent && child.material.opacity < 0.25) return;
      targets.push(child);
    });
    const hits = rc.intersectObjects(targets, false);
    if (!hits.length) return null;

    const hit = hits[0];
    const p = hit.point;
    let rotY = placementState.rotY;
    let posY = p.y;

    const typeMeta = K.CustomAssets.TYPES[placementState.type];
    if (hit.face && typeMeta && typeMeta.wallMount) {
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
      const worldNormal = hit.face.normal.clone().applyMatrix3(normalMatrix).normalize();
      if (Math.abs(worldNormal.y) < 0.45) {
        // ยึดติดผนัง: หันด้านหน้าออกจากผนังอัตโนมัติ
        rotY = Math.atan2(worldNormal.x, worldNormal.z);
        return { x: p.x + worldNormal.x * 0.03, y: Math.max(p.y, 1.35), z: p.z + worldNormal.z * 0.03, rotY };
      }
      // ถ้าชี้บนพื้น ให้ยกระดับแอร์/กล้องขึ้นเล็กน้อย
      posY = Math.max(p.y, 1.35);
    }
    return { x: p.x, y: posY, z: p.z, rotY };
  }

  window.addEventListener('mousemove', (e) => {
    if (!placementState.active || !placementState.ghost) return;
    const modal = document.getElementById('custom-asset-modal');
    if (modal && !modal.classList.contains('hidden')) return;
    if (e.target.closest('.panel, button')) {
      placementState.ghost.visible = false;
      return;
    }

    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    const hitInfo = raycastPlacementTarget(raycaster);
    if (hitInfo) {
      placementState.lastHit = hitInfo;
      placementState.ghost.position.set(hitInfo.x, hitInfo.y, hitInfo.z);
      placementState.ghost.rotation.y = hitInfo.rotY;
      placementState.ghost.visible = true;
    } else {
      placementState.lastHit = null;
      placementState.ghost.visible = false;
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!placementState.active) return;
    const modal = document.getElementById('custom-asset-modal');
    if (modal && !modal.classList.contains('hidden')) return;

    if (e.key === 'r' || e.key === 'R' || e.key === 'พ') {
      placementState.rotY = (placementState.rotY + Math.PI / 2) % (Math.PI * 2);
      if (placementState.ghost && placementState.lastHit) {
        placementState.ghost.rotation.y = placementState.rotY;
      }
    } else if (e.key === 'Escape') {
      setPlacementMode(false);
    }
  });

  function openCustomAssetModal(existingAsset, pendingPos = null) {
    const modal = document.getElementById('custom-asset-modal');
    if (!modal) return;
    placementState.editingAsset = existingAsset || null;
    placementState.pendingPos = pendingPos || null;

    const aType = existingAsset ? existingAsset.assetType : placementState.type;
    const meta = (K.CustomAssets && K.CustomAssets.TYPES[aType]) || { icon: '📦', name: 'อุปกรณ์ 3D', defaultSpec: '' };
    document.getElementById('ca-modal-icon').innerText = meta.icon;
    document.getElementById('ca-modal-title').innerText = existingAsset ? `ข้อมูล/แก้ไข: ${meta.name}` : `เพิ่มอุปกรณ์ใหม่: ${meta.name}`;
    document.getElementById('ca-modal-sub').innerText = existingAsset
      ? `พิกัด: (${existingAsset.x.toFixed(1)}, ${existingAsset.y.toFixed(1)}, ${existingAsset.z.toFixed(1)}) • อาคาร: ${existingAsset.buildingId}`
      : 'กรอกรายละเอียดครุภัณฑ์ทั้ง 6 รายการเพื่อบันทึกถาวร';

    const ctx = getActiveBuildingAndFloor();
    const defaultLoc = state.mode === 'interior' && state.currentBuilding
      ? `${state.currentBuilding.name} (ชั้น ${ctx.floor})`
      : 'ภายนอกอาคาร (แผนผังรวม)';

    document.getElementById('ca-location').value = existingAsset ? (existingAsset.location || '') : defaultLoc;
    document.getElementById('ca-code').value = existingAsset ? (existingAsset.assetCode || '') : '';
    document.getElementById('ca-brand').value = existingAsset ? (existingAsset.brandModel || '') : '';
    document.getElementById('ca-spec').value = existingAsset ? (existingAsset.spec || '') : (meta.defaultSpec || '');
    document.getElementById('ca-year').value = existingAsset ? (existingAsset.purchaseYear || '') : '2568';
    document.getElementById('ca-budget').value = existingAsset ? (existingAsset.budget || '') : '';

    const delBtn = document.getElementById('ca-btn-delete');
    if (delBtn) delBtn.classList.toggle('hidden', !existingAsset);
    document.getElementById('ca-btn-save').innerText = existingAsset ? '💾 บันทึกการแก้ไข' : '💾 บันทึกและวางโมเดล';

    modal.classList.remove('hidden');
  }
  window._kssOpenCustomAssetModal = openCustomAssetModal;

  function closeCustomAssetModal() {
    const modal = document.getElementById('custom-asset-modal');
    if (modal) modal.classList.add('hidden');
    placementState.editingAsset = null;
    placementState.pendingPos = null;
  }

  window._kssPlacementHandleClick = (rc) => {
    if (!placementState.active) return false;
    const hitInfo = raycastPlacementTarget(rc);
    if (!hitInfo) return true;
    openCustomAssetModal(null, hitInfo);
    return true;
  };

  // ผูกปุ่ม UI ของระบบวางอุปกรณ์ 3D
  const btnExtPlace = document.getElementById('btn-ext-place-asset');
  const btnIntPlace = document.getElementById('btn-int-place-asset');
  if (btnExtPlace) btnExtPlace.onclick = () => setPlacementMode(!placementState.active);
  if (btnIntPlace) btnIntPlace.onclick = () => setPlacementMode(!placementState.active);

  const btnAssetCancel = document.getElementById('btn-asset-cancel');
  if (btnAssetCancel) btnAssetCancel.onclick = () => setPlacementMode(false);

  const btnAssetRotate = document.getElementById('btn-asset-rotate');
  if (btnAssetRotate) {
    btnAssetRotate.onclick = () => {
      placementState.rotY = (placementState.rotY + Math.PI / 2) % (Math.PI * 2);
      if (placementState.ghost) placementState.ghost.rotation.y = placementState.rotY;
    };
  }

  document.querySelectorAll('#asset-palette-items .asset-type-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#asset-palette-items .asset-type-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      placementState.type = btn.dataset.type || 'aircon';
      updateGhostMesh();
    };
  });

  const caClose = document.getElementById('ca-modal-close');
  const caCancel = document.getElementById('ca-btn-cancel');
  if (caClose) caClose.onclick = closeCustomAssetModal;
  if (caCancel) caCancel.onclick = closeCustomAssetModal;

  const caForm = document.getElementById('ca-form');
  if (caForm) {
    caForm.onsubmit = async (e) => {
      e.preventDefault();
      const body = {
        location: document.getElementById('ca-location').value.trim(),
        assetCode: document.getElementById('ca-code').value.trim(),
        brandModel: document.getElementById('ca-brand').value.trim(),
        spec: document.getElementById('ca-spec').value.trim(),
        purchaseYear: document.getElementById('ca-year').value.trim(),
        budget: document.getElementById('ca-budget').value.trim()
      };

      try {
        if (placementState.editingAsset) {
          const res = await fetch(`/api/custom-assets/${placementState.editingAsset.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
          const data = await res.json();
          if (data.success && data.asset) {
            const idx = customAssetsList.findIndex(x => x.id === data.asset.id);
            if (idx !== -1) customAssetsList[idx] = data.asset;
          }
        } else if (placementState.pendingPos) {
          const ctx = getActiveBuildingAndFloor();
          const res = await fetch('/api/custom-assets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...body,
              buildingId: ctx.buildingId,
              floor: ctx.floor,
              assetType: placementState.type,
              x: placementState.pendingPos.x,
              y: placementState.pendingPos.y,
              z: placementState.pendingPos.z,
              rotY: placementState.pendingPos.rotY
            })
          });
          const data = await res.json();
          if (data.success && data.asset) {
            customAssetsList.push(data.asset);
          }
        }
        renderCustomAssets();
        closeCustomAssetModal();
      } catch (err) {
        alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล: ' + err.message);
      }
    };
  }

  const caDelete = document.getElementById('ca-btn-delete');
  if (caDelete) {
    caDelete.onclick = async () => {
      if (!placementState.editingAsset) return;
      if (!confirm('ยืนยันลบอุปกรณ์ 3D ชิ้นนี้ออกจากแผนผังหรือไม่?')) return;
      try {
        const res = await fetch(`/api/custom-assets/${placementState.editingAsset.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
          customAssetsList = customAssetsList.filter(x => x.id !== placementState.editingAsset.id);
          renderCustomAssets();
          closeCustomAssetModal();
        }
      } catch (err) {
        alert('เกิดข้อผิดพลาดในการลบข้อมูล: ' + err.message);
      }
    };
  }

  // โหลดอุปกรณ์ 3D ที่บันทึกไว้จากเซิร์ฟเวอร์ตอนเปิดหน้าเว็บ
  fetchCustomAssets();

  // Hide Loading Screen
  const loading = document.getElementById('loading');
  if (loading) {
    loading.style.opacity = '0';
    setTimeout(() => loading.remove(), 400);
  }
})();
