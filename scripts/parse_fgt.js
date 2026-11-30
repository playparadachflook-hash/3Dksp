const fs = require('fs');
const arp = JSON.parse(fs.readFileSync('/tmp/fgt_arp.json', 'utf8')).results || [];
const devs = JSON.parse(fs.readFileSync('/tmp/fgt_devices.json', 'utf8')).results || [];
const ifaces = JSON.parse(fs.readFileSync('/tmp/fgt_ifaces.json', 'utf8')).results || {};

console.log('=== FortiGate Interfaces ===');
for (const [k, v] of Object.entries(ifaces)) {
  if (v.ip && v.ip !== '0.0.0.0') {
    console.log(' - ' + k + ': ' + v.ip + '/' + v.mask + ' (link: ' + v.link + ')');
  }
}

console.log('\n=== Detected Devices (' + devs.length + ') ===');
devs.forEach(d => {
  console.log(' - IP: ' + (d.ipv4_address || 'N/A') + ' | Host: ' + (d.hostname || '-') + ' | Vendor: ' + (d.hardware_vendor || '-') + ' | OS: ' + (d.os_name || '-') + ' | MAC: ' + (d.mac || '-'));
});

console.log('\n=== Total ARP Table Entries: ' + arp.length + ' ===');
const byIface = {};
arp.forEach(a => {
  byIface[a.interface] = (byIface[a.interface] || []);
  byIface[a.interface].push(a);
});
for (const [iface, entries] of Object.entries(byIface)) {
  console.log('\n--- Interface ' + iface + ' (' + entries.length + ' hosts) ---');
  entries.forEach(e => {
    console.log('   ' + e.ip.padEnd(16) + ' | MAC: ' + e.mac);
  });
}
