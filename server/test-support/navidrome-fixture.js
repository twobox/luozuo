import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';

// Synthetic audio and metadata only, never any real library or credentials.
export const fixtureUser = 'fixture-user';
export const fixturePassword = 'fixture-password';
export const tracks = [
  { id:'one', title:'山间晚风', artist:'测试乐队', album:'旅行日记', duration:30, coverArt:'one-cover' },
  { id:'two', title:'午后小曲', artist:'测试歌手', album:'日常', duration:30, coverArt:'two-cover' },
  { id:'three', title:'清晨练习', artist:'测试乐队', album:'旅行日记', duration:30 },
  { id:'short', title:'短测试音', artist:'测试', duration:1 },
];
const stallTrack={id:'stall',title:'缓冲中断测试',artist:'网络测试',album:'故障模拟',duration:30};
const pagedSongs = Array.from({length:45},(_,i)=>({id:'page-'+i,title:'分页测试 '+(i+1),artist:'分页歌手',album:'分页专辑',duration:30}));
const albumList = [{id:'travel',name:'旅行日记',artist:'测试乐队',songCount:2,coverArt:'one-cover'},
  {id:'daily',name:'日常',artist:'测试歌手',songCount:1,coverArt:'two-cover'}];
const artistList = [{id:'band',name:'测试乐队',albumCount:1},{id:'singer',name:'测试歌手',albumCount:1}];
function wave(seconds=30, rate=8000) {
  const length=seconds*rate*2, b=Buffer.alloc(44+length);
  b.write('RIFF'); b.writeUInt32LE(36+length,4); b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);
  b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(length,40);
  // Low amplitude original test tone.
  for(let i=0;i<seconds*rate;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*220*i/rate)*250),44+i*2);
  return b;
}
export async function startNavidromeFixture(port=0) {
  const audio=wave(), short=wave(1), stalled=wave(30,44100);
  // 1×1 PNG placeholder generated for media proxy tests.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN1sAAAAASUVORK5CYII=','base64');
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const p=url.searchParams;
    const reply=(body={})=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({'subsonic-response':{status:'ok',...body}}));
    if(p.get('u')!==fixtureUser||p.get('t')!==createHash('md5').update(fixturePassword+p.get('s')).digest('hex')){
      return reply({status:'failed',error:{code:40,message:'invalid login'}});
    }
    const op=url.pathname.split('/').at(-1).replace('.view','');
    if(op==='ping')return reply();
    if(op==='getMusicFolders')return reply({musicFolders:{musicFolder:[{id:1,name:'测试曲库'}]}});
    if(op==='search3'){
      const offset=Number(p.get('songOffset')||0), size=Number(p.get('songCount')||40);
      return reply({searchResult3:{song:[...tracks,...pagedSongs,stallTrack].filter(t=>[t.title,t.artist,t.album].join(' ').includes(p.get('query'))).slice(offset,offset+size)}});
    }
    if(op==='getArtists')return reply({artists:{index:[{name:'测',artist:artistList}]}});
    if(op==='getArtist')return reply({artist:{album:albumList.filter(a=>a.artist===artistList.find(a=>a.id===p.get('id'))?.name)}});
    if(op==='getAlbumList2'){const offset=Number(p.get('offset')||0),size=Number(p.get('size')||40);return reply({albumList2:{album:albumList.slice(offset,offset+size)}});}
    if(op==='getAlbum')return reply({album:{song:tracks.filter(t=>t.album===albumList.find(a=>a.id===p.get('id'))?.name)}});
    if(op==='getRandomSongs')return reply({randomSongs:{song:tracks}});
    if(op==='getPlaylists')return reply({playlists:{playlist:[{id:'playlist',name:'测试歌单',songCount:3}]}});
    if(op==='getPlaylist')return reply({playlist:{entry:tracks.slice(0,3)}});
    if(op==='getSong'){const song=[...tracks,...pagedSongs,stallTrack].find(t=>t.id===p.get('id'));return song?reply({song}):reply({status:'failed',error:{code:70}});}
    if(op==='getLyricsBySongId'){
      const id=p.get('id');
      const structuredLyrics=id==='one'?[{synced:true,offset:100,line:[{start:100,value:'测试第一行'},{start:2500,value:'测试第二行'},{start:12000,value:'测试第三行'}]}]:
        id==='two'?[{synced:false,line:[{value:'普通测试歌词'},{value:'没有时间轴'}]}]:[];
      return reply({lyricsList:{structuredLyrics}});
    }
    if(op==='getCoverArt')return res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length}).end(png);
    if(op==='stream'){
      const b=p.get('id')==='short'?short:p.get('id')==='stall'?stalled:audio;
      const range=req.headers.range;
      const send=(start,end,status,headers)=>{
        res.writeHead(status,headers);
        const bytes=b.subarray(start,end+1);
        if(p.get('id')!=='stall'||start!==0||bytes.length<529244)return res.end(bytes);
        res.write(bytes.subarray(0,529244));
        const timer=setTimeout(()=>{if(!res.destroyed)res.end(bytes.subarray(529244));},10000);
        timer.unref();res.once('close',()=>clearTimeout(timer));
      };
      if(range){
        const match=range.match(/^bytes=(\d+)-(\d*)$/);
        if(!match||Number(match[1])>=b.length)return res.writeHead(416,{'Content-Range':'bytes */'+b.length}).end();
        const start=Number(match[1]),end=Math.min(match[2]?Number(match[2]):b.length-1,b.length-1);
        return send(start,end,206,{'Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${b.length}`,'Content-Length':end-start+1});
      }
      return send(0,b.length-1,200,{'Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Length':b.length});
    }
    reply({status:'failed',error:{code:70}});
  });
  server.listen(port,'127.0.0.1');await once(server,'listening');
  return { server,url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}) };
}
