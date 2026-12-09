// Ku qor nooca app-ka user-agent-ka (MachadkaKhadiijaApp/1.0.N) si website-ku u ogaado nooca la rakibay.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'capacitor.config.json');
const build = String(process.argv[2] || '0').replace(/\D/g, '') || '0';
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
cfg.appendUserAgent = `MachadkaKhadiijaApp/1.0.${build}`;
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log('appendUserAgent =', cfg.appendUserAgent);
