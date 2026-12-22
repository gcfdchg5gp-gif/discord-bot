const http = require('http');
http.createServer((_, res) => res.end('OK')).listen(process.env.PORT || 3000);
