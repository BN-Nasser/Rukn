// Use the tarballs verified by flatpak-builder for npm's offline install.
const fs = require('node:fs');
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
for (const entry of Object.values(lock.packages)) {
    if (!entry.resolved) continue;
    const digest = Buffer.from(entry.integrity.slice('sha512-'.length), 'base64').toString('hex');
    entry.resolved = 'file:' + process.cwd() + '/npm-sources/' + digest + '.tgz';
}
fs.writeFileSync('package-lock.json', JSON.stringify(lock));
