const http=require('http'),fs=require('fs'),path=require('path');
http.createServer((q,s)=>{const f=path.join('/tmp/shots/node_modules/@fontsource/inter/files',path.basename(decodeURIComponent(q.url.split('?')[0])));
fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':'font/woff2','Access-Control-Allow-Origin':'*'});s.end(d);});}).listen(8090,'127.0.0.1');
