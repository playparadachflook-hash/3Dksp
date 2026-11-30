/**
 * Custom Placed 3D Assets Module (คลังโมเดลอุปกรณ์ 3D สำหรับคลิกวางเพิ่มเติมบนแผนผัง)
 * รองรับ: แอร์, พัดลม, คอมพิวเตอร์, เครื่องพิมพ์, กล้องวงจรปิด, ตู้เอกสาร
 */
(function () {
  const K = (window.KSS = window.KSS || {});
  const M = K.M;

  const ASSET_TYPES = {
    aircon:  { id: 'aircon',  icon: '❄️', name: 'แอร์ (เครื่องปรับอากาศ)', wallMount: true,  defaultSpec: '12,000 - 24,000 BTU Inverter' },
    fan:     { id: 'fan',     icon: '🌀', name: 'พัดลม',                  wallMount: false, defaultSpec: 'พัดลมตั้งพื้น 16-18 นิ้ว' },
    pc:      { id: 'pc',      icon: '🖥️', name: 'คอมพิวเตอร์',            wallMount: false, defaultSpec: 'Core i5 / RAM 16GB / SSD 512GB' },
    printer: { id: 'printer', icon: '🖨️', name: 'เครื่องพิมพ์ / ปริ้นเตอร์', wallMount: false, defaultSpec: 'Laser Printer / All-in-One' },
    cctv:         { id: 'cctv',         icon: '📹', name: 'กล้องวงจรปิด (CCTV)',      wallMount: true,  defaultSpec: 'IP Camera 4MP PoE Night Vision' },
    cabinet:      { id: 'cabinet',      icon: '🗄️', name: 'ตู้ / ชั้นวางของ',          wallMount: false, defaultSpec: 'ตู้เหล็กเก็บเอกสาร 2 บาน' },
    extinguisher: { id: 'extinguisher', icon: '🧯', name: 'ถังดับเพลิง',              wallMount: false, defaultSpec: 'ถังดับเพลิงเคมีแห้ง / CO2 ขนาด 15 ปอนด์' }
  };

  function makeMat(color, isGhost, opts = {}) {
    if (isGhost) {
      return new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
    }
    return M.mat(color, opts);
  }

  function buildMesh(assetType, isGhost = false) {
    const g = new THREE.Group();

    if (assetType === 'aircon') {
      // แอร์ติดผนังสีขาวทรงทันสมัย (ศูนย์กลางด้านหลังอยู่ที่ z = 0, ยื่นออก +Z)
      const bodyMat = makeMat(0xffffff, isGhost, { roughness: 0.25 });
      const ventMat = makeMat(0x1e293b, isGhost, { roughness: 0.5 });
      const ledMat = makeMat(0x10b981, isGhost, { emissive: 0x10b981, emissiveIntensity: 0.8 });

      const body = M.box(g, 0.92, 0.28, 0.22, bodyMat, 0, 0, 0.11);
      // ช่องลมเป่าด้านล่าง
      M.box(g, 0.84, 0.05, 0.08, ventMat, 0, -0.12, 0.16);
      // บานสวิงปรับทิศลม
      M.box(g, 0.84, 0.02, 0.05, bodyMat, 0, -0.14, 0.20);
      // เส้นตกแต่ง & ไฟสถานะ LED สีเขียว
      M.box(g, 0.88, 0.015, 0.01, makeMat(0x0284c7, isGhost), 0, 0.05, 0.222);
      M.box(g, 0.06, 0.02, 0.01, ledMat, 0.34, -0.05, 0.222);
      if (!isGhost && body) body.castShadow = true;

    } else if (assetType === 'fan') {
      // พัดลมตั้งพื้น (ฐานอยู่ที่ y = 0)
      const baseMat = makeMat(0xf8fafc, isGhost, { roughness: 0.35 });
      const poleMat = makeMat(0x94a3b8, isGhost, { metalness: 0.5, roughness: 0.3 });
      const bladeMat = makeMat(0x0284c7, isGhost, { roughness: 0.3 });
      const grillMat = makeMat(0xe2e8f0, isGhost, { transparent: true, opacity: isGhost ? 0.5 : 0.75 });

      M.cyl(g, 0.19, 0.21, 0.04, baseMat, 0, 0.02, 0, 18);     // ฐานกลม
      M.cyl(g, 0.025, 0.03, 0.72, poleMat, 0, 0.38, 0, 12);    // เสาปรับระดับ
      M.box(g, 0.08, 0.10, 0.14, baseMat, 0, 0.78, -0.04);     // มอเตอร์ด้านหลัง
      // ตะแกรงครอบใบพัด
      const grill = M.cyl(g, 0.22, 0.22, 0.06, grillMat, 0, 0.82, 0.06, 20);
      grill.rotation.x = Math.PI / 2;
      // ใบพัด 3 แฉกสีฟ้า
      for (let i = 0; i < 3; i++) {
        const blade = M.box(g, 0.06, 0.17, 0.015, bladeMat, 0, 0.82, 0.06);
        blade.rotation.z = (i * Math.PI * 2) / 3;
        blade.geometry.translate(0, 0.08, 0);
      }
      M.cyl(g, 0.04, 0.04, 0.04, baseMat, 0, 0.82, 0.07, 12).rotation.x = Math.PI / 2;

    } else if (assetType === 'pc') {
      // ชุดคอมพิวเตอร์ All-in-One (ฐานอยู่ที่ y = 0)
      const bodyMat = makeMat(0x0f172a, isGhost, { roughness: 0.35 });
      const standMat = makeMat(0x475569, isGhost, { metalness: 0.4, roughness: 0.3 });
      const screenMat = makeMat(0x0284c7, isGhost, { emissive: 0x0284c7, emissiveIntensity: 0.55 });

      M.box(g, 0.22, 0.02, 0.16, standMat, 0, 0.01, -0.02);    // ฐานตั้งจอ
      M.box(g, 0.05, 0.14, 0.04, standMat, 0, 0.08, -0.04);    // ขาตั้ง
      M.box(g, 0.54, 0.33, 0.03, bodyMat, 0, 0.26, -0.02);     // ตัวจอ
      M.box(g, 0.50, 0.29, 0.01, screenMat, 0, 0.26, -0.002);  // หน้าจอเรืองแสงสีฟ้า (+Z)
      M.box(g, 0.38, 0.015, 0.13, bodyMat, -0.04, 0.01, 0.14); // แป้นพิมพ์
      M.box(g, 0.06, 0.02, 0.09, standMat, 0.22, 0.012, 0.14); // เมาส์

    } else if (assetType === 'printer') {
      // เครื่องพิมพ์ Laser / Inkjet (ฐานอยู่ที่ y = 0)
      const bodyMat = makeMat(0xf8fafc, isGhost, { roughness: 0.35 });
      const darkMat = makeMat(0x334155, isGhost, { roughness: 0.5 });
      const ledMat = makeMat(0x10b981, isGhost, { emissive: 0x10b981, emissiveIntensity: 0.7 });

      M.box(g, 0.38, 0.22, 0.32, bodyMat, 0, 0.11, 0);
      M.box(g, 0.30, 0.05, 0.12, darkMat, 0, 0.23, -0.06);     // ถาดรับกระดาษด้านบน
      M.box(g, 0.24, 0.015, 0.14, makeMat(0xffffff, isGhost), 0, 0.27, -0.10); // แผ่นกระดาษ
      M.box(g, 0.26, 0.04, 0.08, darkMat, 0, 0.04, 0.17);      // ถาดกระดาษออกด้านหน้า
      M.box(g, 0.05, 0.02, 0.01, ledMat, 0.13, 0.17, 0.162);   // ไฟสถานะ

    } else if (assetType === 'cctv') {
      // กล้องวงจรปิด CCTV (ฐานยึดผนังอยู่ที่ z = 0)
      const bodyMat = makeMat(0xf8fafc, isGhost, { roughness: 0.3 });
      const lensMat = makeMat(0x0f172a, isGhost, { roughness: 0.1, metalness: 0.8 });
      const ledMat = makeMat(0xef4444, isGhost, { emissive: 0xef4444, emissiveIntensity: 0.9 });

      M.cyl(g, 0.06, 0.06, 0.03, bodyMat, 0, 0, 0.015, 12).rotation.x = Math.PI / 2;
      M.box(g, 0.03, 0.03, 0.14, makeMat(0x64748b, isGhost), 0, 0, 0.09); // ขาจับ
      const cam = M.box(g, 0.10, 0.09, 0.20, bodyMat, 0, -0.03, 0.20);    // ตัวกล้อง
      cam.rotation.x = 0.25;
      const lens = M.cyl(g, 0.035, 0.035, 0.03, lensMat, 0, -0.055, 0.30, 14);
      lens.rotation.x = Math.PI / 2 + 0.25;
      M.box(g, 0.015, 0.015, 0.01, ledMat, 0.03, -0.03, 0.30);

    } else if (assetType === 'cabinet') {
      // ตู้เอกสาร 2 บาน (ฐานอยู่ที่ y = 0)
      const bodyMat = makeMat(0x94a3b8, isGhost, { roughness: 0.45 });
      const doorMat = makeMat(0xf1f5f9, isGhost, { roughness: 0.35 });
      const handleMat = makeMat(0x334155, isGhost);

      M.box(g, 0.90, 1.35, 0.42, bodyMat, 0, 0.675, 0);
      M.box(g, 0.42, 1.24, 0.02, doorMat, -0.22, 0.675, 0.215);
      M.box(g, 0.42, 1.24, 0.02, doorMat, 0.22, 0.675, 0.215);
      M.box(g, 0.02, 0.16, 0.02, handleMat, -0.05, 0.70, 0.23);
      M.box(g, 0.02, 0.16, 0.02, handleMat, 0.05, 0.70, 0.23);

    } else if (assetType === 'extinguisher') {
      // ถังดับเพลิงสีแดงสด (ฐานอยู่ที่ y = 0)
      const redMat = makeMat(0xdc2626, isGhost, { roughness: 0.3, metalness: 0.2 });
      const blackMat = makeMat(0x1e293b, isGhost, { roughness: 0.5 });
      const silverMat = makeMat(0xcbd5e1, isGhost, { metalness: 0.7, roughness: 0.25 });
      const labelMat = makeMat(0xfef08a, isGhost, { roughness: 0.4 });

      M.cyl(g, 0.11, 0.11, 0.52, redMat, 0, 0.26, 0, 18);        // ตัวถังทรงกระบอกสีแดง
      M.cyl(g, 0.07, 0.11, 0.06, redMat, 0, 0.55, 0, 18);        // ไหล่ถังโค้ง
      M.cyl(g, 0.113, 0.113, 0.12, labelMat, 0, 0.30, 0, 18);    // แถบฉลากสีเหลืองรอบถัง
      M.cyl(g, 0.025, 0.025, 0.08, silverMat, 0, 0.61, 0, 10);   // คอวาล์ว
      M.box(g, 0.14, 0.025, 0.03, blackMat, -0.02, 0.66, 0);     // คันบีบฉีด
      M.box(g, 0.04, 0.04, 0.02, makeMat(0xffffff, isGhost), 0, 0.62, 0.035); // เกจวัดความดัน
      // สายฉีดสีดำด้านข้าง
      M.box(g, 0.025, 0.38, 0.025, blackMat, 0.125, 0.38, 0);
      M.cyl(g, 0.02, 0.03, 0.09, blackMat, 0.125, 0.18, 0, 10);  // หัวฉีด
    }

    return g;
  }

  K.CustomAssets = {
    TYPES: ASSET_TYPES,
    buildMesh
  };
})();
