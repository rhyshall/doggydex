const fs = require('node:fs');
const html = fs.readFileSync('privacy-policy.html', 'utf8');
const style = html.match(/<style>([\s\S]*?)<\/style>/);
if (!style) throw Error('Missing privacy policy styles');
fs.writeFileSync('hosting/email-action/privacy-policy.css', style[1]);
fs.writeFileSync('hosting/email-action/privacy-policy.html', html.replace(style[0], '<link rel="stylesheet" href="/privacy-policy.css">'));
const deletion = fs.readFileSync('account-deletion.html', 'utf8');
fs.writeFileSync('hosting/email-action/account-deletion.html', deletion.replace(/<style>[\s\S]*?<\/style>/, '<link rel="stylesheet" href="/privacy-policy.css">'));
console.log('Prepared public privacy page using the existing strict Hosting CSP.');
