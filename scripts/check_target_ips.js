const fs = require('fs');
const arp = JSON.parse(fs.readFileSync('/tmp/fgt_arp.json', 'utf8')).results || [];
const devs = JSON.parse(fs.readFileSync('/tmp/fgt_devices.json', 'utf8')).results || [];
const dhcp = JSON.parse(fs.readFileSync('/tmp/fgt_dhcp.json', 'utf8')).results || [];
const dhcpSrv = JSON.parse(fs.readFileSync('/tmp/fgt_dhcp_server.json', 'utf8')).results || [];

console.log('=== Checking 10.10.100.8 and 10.10.100.9 ===');

['10.10.100.8', '10.10.100.9', '10.10.100.10'].forEach(ip => {
  console.log('\nTarget IP: ' + ip);
  const a = arp.find(x => x.ip === ip);
  console.log(' ARP:', a || 'Not in ARP');
  const d = devs.find(x => x.ipv4_address === ip);
  console.log(' Device:', d || 'Not in Device DB');
  const h = dhcp.find(x => x.ip === ip);
  console.log(' DHCP Lease:', h || 'Not in DHCP Leases');
});

// Check if any reserved DHCP addresses match
dhcpSrv.forEach(s => {
  if (s['reserved-address']) {
    s['reserved-address'].forEach(r => {
      if (r.ip === '10.10.100.8' || r.ip === '10.10.100.9') {
        console.log(' DHCP Reserved:', r);
      }
    });
  }
});
