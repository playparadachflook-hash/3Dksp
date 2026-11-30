const fs = require('fs');

const arp = JSON.parse(fs.readFileSync('/tmp/fgt_arp.json', 'utf8')).results || [];
const devs = JSON.parse(fs.readFileSync('/tmp/fgt_devices.json', 'utf8')).results || [];
const dhcp = JSON.parse(fs.readFileSync('/tmp/fgt_dhcp.json', 'utf8')).results || [];
const dhcpServer = JSON.parse(fs.readFileSync('/tmp/fgt_dhcp_server.json', 'utf8')).results || [];

// Create a combined lookup map by IP and by MAC
const ipMap = new Map();

function getOrCreate(ip) {
  if (!ipMap.has(ip)) {
    ipMap.set(ip, { ip, mac: '', hostname: '', vendor: '', os: '', iface: '', source: [] });
  }
  return ipMap.get(ip);
}

// 1. Ingest ARP
arp.forEach(a => {
  if (!a.ip || a.ip === '0.0.0.0') return;
  const item = getOrCreate(a.ip);
  item.mac = a.mac || item.mac;
  item.iface = a.interface || item.iface;
  item.source.push('ARP');
});

// 2. Ingest Devices
devs.forEach(d => {
  if (!d.ipv4_address) return;
  const item = getOrCreate(d.ipv4_address);
  item.mac = d.mac || item.mac;
  item.hostname = d.hostname || item.hostname;
  item.vendor = d.hardware_vendor || item.vendor;
  item.os = (d.os_name ? d.os_name + (d.os_version ? ' ' + d.os_version : '') : '') || item.os;
  item.source.push('DeviceInventory');
});

// 3. Ingest DHCP Leases
dhcp.forEach(h => {
  if (!h.ip) return;
  const item = getOrCreate(h.ip);
  item.mac = h.mac || item.mac;
  item.hostname = h.hostname || item.hostname;
  item.iface = h.interface || item.iface;
  item.source.push('DHCP');
});

// 4. Ingest Reserved DHCP IPs from DHCP Server CMDB
dhcpServer.forEach(srv => {
  if (srv['reserved-address']) {
    srv['reserved-address'].forEach(res => {
      if (res.ip) {
        const item = getOrCreate(res.ip);
        item.mac = res.mac || item.mac;
        item.hostname = res.description || item.hostname;
        item.iface = srv.interface || item.iface;
        item.source.push('DHCP-Reserved');
      }
    });
  }
});

// Helper to identify device role / type
function classify(item) {
  const ip = item.ip;
  const mac = (item.mac || '').toLowerCase();
  const iface = item.iface;

  if (iface === 'vlan100' || iface === 'Vlan101' || ip.startsWith('10.10.100.') || ip.startsWith('10.10.101.')) {
    return 'SWITCH / NETWORK';
  }
  if (iface === 'vlan192' || ip.startsWith('192.168.2.')) {
    return 'SERVER / INFRASTRUCTURE';
  }
  if (ip.startsWith('10.10.60.')) {
    return 'CLIENT (IPD Ward)';
  }
  if (ip.startsWith('10.10.20.')) {
    return 'CLIENT (Hospital Lan / OPD / ER)';
  }
  if (ip.startsWith('10.10.30.')) {
    return 'CLIENT (Admin / Office)';
  }
  if (ip.startsWith('10.10.40.')) {
    return 'CLIENT (Printers / Devices)';
  }
  if (ip.startsWith('10.10.10.')) {
    return 'NETWORK / CLIENT (VLAN 10)';
  }
  return 'OTHER (' + iface + ')';
}

const list = Array.from(ipMap.values());
list.sort((a, b) => {
  const numA = a.ip.split('.').reduce((acc, oct) => (acc << 8) + parseInt(oct, 10), 0) >>> 0;
  const numB = b.ip.split('.').reduce((acc, oct) => (acc << 8) + parseInt(oct, 10), 0) >>> 0;
  return numA - numB;
});

// Group by classification
const groups = {};
list.forEach(item => {
  const cat = classify(item);
  groups[cat] = groups[cat] || [];
  groups[cat].push(item);
});

console.log('======================================================================');
console.log('             KHOK SI SUPHAN HOSPITAL - NETWORK INVENTORY             ');
console.log('======================================================================\n');

for (const [cat, items] of Object.entries(groups)) {
  console.log(`\n### ${cat} (${items.length} devices)`);
  console.log('-'.repeat(90));
  console.log('IP Address'.padEnd(18) + 'MAC Address'.padEnd(20) + 'Interface'.padEnd(14) + 'Hostname / Vendor / Info');
  console.log('-'.repeat(90));
  items.forEach(d => {
    let info = [];
    if (d.hostname) info.push(d.hostname);
    if (d.vendor) info.push(d.vendor);
    if (d.os) info.push(d.os);
    console.log(
      d.ip.padEnd(18) +
      (d.mac || '-').padEnd(20) +
      (d.iface || '-').padEnd(14) +
      (info.join(' | ') || '-')
    );
  });
}

// Write JSON output to /tmp/live_hospital_devices.json
fs.writeFileSync('/tmp/live_hospital_devices.json', JSON.stringify(list, null, 2), 'utf8');
console.log(`\n[SUCCESS] Wrote ${list.length} total live devices to /tmp/live_hospital_devices.json`);
