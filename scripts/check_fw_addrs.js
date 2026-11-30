const fs = require('fs');
const addrs = JSON.parse(fs.readFileSync('/tmp/fgt_fw_addresses.json', 'utf8')).results || [];
console.log('=== Checking Firewall Address Objects for 10.10.100.x ===');
addrs.forEach(a => {
  const str = JSON.stringify(a);
  if (str.includes('10.10.100.') || str.toLowerCase().includes('switch') || str.toLowerCase().includes('sw-') || str.toLowerCase().includes('sw_')) {
    console.log(' - Name: ' + a.name + ' | Subnet: ' + a.subnet + ' | Comment: ' + (a.comment || '-'));
  }
});
