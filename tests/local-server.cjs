const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {createHandler}=require('../api/room');
const root=path.resolve(__dirname,'..'), rows=new Map();
const store=async(op,code,revision,state)=>{
  if(op==='create'){if(rows.has(code))return false;rows.set(code,{state:structuredClone(state),revision:1});return true;}
  if(op==='read')return rows.has(code)?structuredClone(rows.get(code)):null;
  if(op==='write'){if(rows.get(code)?.revision!==revision)return false;rows.set(code,{state:structuredClone(state),revision:revision+1});return true;}
};
const api=createHandler(store);
const mime={'.html':'text/html; charset=UTF-8','.js':'text/javascript; charset=UTF-8','.css':'text/css; charset=UTF-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/room'){
    let body='';for await(const c of req)body+=c;
    res.status=function(code){this.statusCode=code;return this;};
    res.json=function(data){this.setHeader('Content-Type','application/json');this.end(JSON.stringify(data));};
    return api({method:req.method,body},res);
  }
  const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  try{const bytes=fs.readFileSync(file);res.setHeader('Content-Type',mime[path.extname(file)]??'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end('missing');}
}).listen(4173,'127.0.0.1',()=>console.log('Election testing server at http://127.0.0.1:4173'));
