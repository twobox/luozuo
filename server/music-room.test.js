import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { io as connect } from 'socket.io-client';
import { createApp } from './index.js';
import { hashPassword,writeAuthFile } from './auth-store.js';
import { loadSettings } from './settings-store.js';
import { startNavidromeFixture,fixturePassword,fixtureUser } from './test-support/navidrome-fixture.js';

test('音乐房与管理后台：服务配置、创建口令、邀请、全员点歌、房主权限、同步、流媒体授权与原游戏隔离', async () => {
  const dir=await mkdtemp(join(tmpdir(),'luozuo-music-test-'));
  const file=join(dir,'auth.json');
  const fixture=await startNavidromeFixture();
  const sockets=[];
  let app;
  try {
    await writeAuthFile(file,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});
    app=await createApp({file,roomTimings:{sweepInterval:30,reconnectWindow:2000}});
    app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
    const origin='http://127.0.0.1:'+app.server.address().port;
    async function http(path,method='GET',body,cookie,requestOrigin=origin,headers={}) {
      return fetch(origin+path,{method,headers:{...headers,...(cookie&&{Cookie:cookie}),...(method!=='GET'&&{Origin:requestOrigin,'Content-Type':'application/json'})},...(method!=='GET'&&{body:JSON.stringify(body??{})})});
    }
    async function login(role,password){const res=await http('/api/'+role+'/login','POST',{password});assert.equal(res.status,200);return res.headers.get('set-cookie').split(';')[0];}
    const admin=await login('admin','sample-admin'), aCookie=await login('auth','sample-access'), bCookie=await login('auth','sample-access');
    assert.equal((await http('/api/admin/settings','GET',null,aCookie)).status,401);
    assert.equal((await http('/api/admin/settings/music','PUT',{},admin,'https://example.invalid')).status,403);
    async function client(cookie,query) {
      const socket=connect(origin,{transports:['websocket'],reconnection:false,extraHeaders:{Cookie:cookie},query});
      sockets.push(socket);await once(socket,'connect');
      socket.on('room:update',room=>{socket.view=room;});
      return socket;
    }
    const a=await client(aCookie), b=await client(bCookie);
    const emit=(s,e,p={})=>s.timeout(6000).emitWithAck(e,p);
    const create=(s,p={})=>emit(s,'room:create',{game:'music-room',name:'房主',...p});
    assert.match((await create(a)).error,/尚未配置/);
    const music={url:fixture.url,username:fixtureUser,password:fixturePassword,bitrate:0};
    let response=await http('/api/admin/settings/music/test','POST',music,admin);
    assert.deepEqual((await response.json()).libraries,[{id:'1',name:'测试曲库'}]);
    response=await http('/api/admin/settings/music','PUT',music,admin);
    assert.equal(response.status,200);
    const saved=await response.json();assert.equal(saved.music.hasPassword,true);assert.equal(saved.music.password,undefined);
    assert.equal(JSON.stringify(saved).includes(fixturePassword),false);
    response=await http('/api/admin/settings/rooms/music-room','PUT',{enabled:true,capacity:3,password:'4321'},admin);
    assert.equal(response.status,200);
    const privateFile=join(dir,'settings.json');
    assert.equal((await stat(privateFile)).mode&0o777,0o600);
    const raw=await readFile(privateFile,'utf8');assert.equal(raw.includes('4321'),false);
    const restored=await loadSettings(file); assert.equal(restored.music().username,fixtureUser);assert.equal(restored.publicPolicy('music-room').passwordRequired,true);
    assert.equal((await emit(a,'room:policies')).policies['music-room'].passwordRequired,true);
    assert.match((await create(a)).error,/创建口令/);
    assert.match((await create(a,{creationPassword:'wrong'})).error,/创建口令/);
    const created=await create(a,{creationPassword:'4321'});assert.equal(created.ok,true);assert.deepEqual(created.room.seats,[]);
    const code=created.room.code;
    assert.equal((await emit(b,'room:list',{game:'music-room'})).rooms.length,0); // private by default
    assert.match((await emit(b,'room:join',{code,name:'好友'})).error,/仅邀请/);
    const invite=(await emit(a,'room:invite')).invite;
    const grant=await http('/api/auth/invite','POST',{code,token:invite.token});
    assert.equal(grant.status,200);
    const guestCookie=grant.headers.get('set-cookie').split(';')[0];
    const guest=await client(guestCookie,{room:code});
    const joined=await emit(guest,'room:join',{code,name:'好友'});assert.equal(joined.ok,true);
    const third=await client(guestCookie,{room:code});
    assert.equal((await emit(third,'room:join',{code,name:'第三位'})).ok,true);
    const fourth=await client(guestCookie,{room:code});
    assert.match((await emit(fourth,'room:join',{code,name:'第四位'})).error,/房间已满/);
    await emit(third,'room:leave');third.disconnect();fourth.disconnect();
    assert.equal(joined.room.music.permissions.skip,true);
    assert.match((await emit(guest,'room:create',{game:'gomoku',name:'好友'})).error,/访问口令/);
    const act=(s,action,p={})=>emit(s,'music:action',{action,...p});
    const browse=await emit(guest,'music:browse',{kind:'search',query:'测试乐队'});assert.equal(browse.tracks.length,2);
    assert.equal((await emit(guest,'music:browse',{kind:'playlists'})).playlists[0].id,'playlist');
    assert.equal((await emit(guest,'music:browse',{kind:'playlist',id:'playlist'})).tracks.length,3);
    const page1=await emit(guest,'music:browse',{kind:'search',query:'分页测试'});
    assert.equal(page1.tracks.length,40);assert.equal(page1.hasMore,true);
    const page2=await emit(guest,'music:browse',{kind:'search',query:'分页测试',offset:page1.nextOffset});
    assert.equal(page2.tracks.length,5);assert.equal(page2.hasMore,false);
    assert.notEqual(page1.tracks.at(-1).id,page2.tracks[0].id);
    assert.match((await emit(guest,'music:browse',{kind:'search',query:'分页测试',offset:-1})).error,/页码/);
    const artists=await emit(guest,'music:browse',{kind:'artists'});assert.equal(artists.artists[0].id,'band');
    const albums=await emit(guest,'music:browse',{kind:'albums'});assert.equal(albums.albums.length,2);
    assert.equal((await emit(guest,'music:browse',{kind:'artist',id:'band'})).albums[0].id,'travel');
    assert.equal((await emit(guest,'music:browse',{kind:'album',id:'travel'})).tracks.length,2);

    assert.equal((await act(guest,'add',{id:'one'})).ok,true);assert.equal(a.view.music.current.id,'one');
    assert.equal((await act(a,'addBatch',{ids:['two','three']})).ok,true);
    assert.equal(a.view.music.queue.length,2);
    assert.match((await act(guest,'addBatch',{ids:['unseen']})).error,/过期/);
    assert.match((await act(guest,'addBatch',{playlistId:'playlist',position:'next'})).error,/均已点播/);
    assert.match((await act(guest,'add',{id:'one',position:'next'})).error,/正在播放/);
    assert.match((await act(guest,'add',{id:'two'})).error,/已经点播/);
    const first=a.view.music.queue[0];
    const target=a.view.music.queue[1];
    await act(guest,'reorder',{itemId:first.itemId,targetId:target.itemId,to:'after'});
    assert.deepEqual(a.view.music.queue.map(t=>t.id),['three','two']);
    // Priority for an existing song moves its original item, never duplicates it.
    assert.equal((await act(guest,'add',{id:'two',position:'next'})).ok,true);
    assert.deepEqual(a.view.music.queue.map(t=>t.id),['two','three']);
    assert.equal(a.view.music.queue[0].itemId,first.itemId);
    // Two simultaneous adds (plus duplicate IDs within a batch) cannot duplicate tracks.
    const concurrent=await Promise.all([act(guest,'add',{id:'short'}),act(a,'add',{id:'short'})]);
    assert.equal(concurrent.filter(r=>r.ok).length,1);
    assert.equal(a.view.music.queue.filter(t=>t.id==='short').length,1);
    await act(a,'remove',{itemId:a.view.music.queue.find(t=>t.id==='short').itemId});
    assert.equal((await act(a,'addBatch',{ids:['one','two','page-0','page-0']})).ok,true);
    assert.deepEqual(a.view.music.queue.map(t=>t.id),['two','three','page-0']);
    await act(a,'remove',{itemId:a.view.music.queue[2].itemId});
    const id=a.view.music.queue[1].itemId;
    await act(guest,'reorder',{itemId:id,to:'top'});assert.equal(a.view.music.queue[0].id,'three');
    const lyrics=await emit(guest,'music:lyrics',{id:'one'});
    assert.deepEqual(lyrics.lyrics,{synced:true,lines:[{text:'测试第一行',start:0},{text:'测试第二行',start:2.4},{text:'测试第三行',start:11.9}]});
    assert.deepEqual((await emit(a,'music:lyrics',{id:'one'})).lyrics,lyrics.lyrics);
    assert.match((await emit(guest,'music:lyrics',{id:'two'})).error,/当前歌曲/);
    const url=(room,kind,id)=>'/api/music/'+code+'/'+kind+'?'+new URLSearchParams({id,key:room.musicAccess});
    const streamUrl=url(guest.view,'stream','one');
    assert.equal((await http(streamUrl)).status,403);
    assert.equal((await http(streamUrl,'GET',null,bCookie)).status,403);
    response=await http(streamUrl,'GET',null,guestCookie,origin,{Range:'bytes=0-63'});
    assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,64);
    assert.equal((await http(url(guest.view,'stream','two'),'GET',null,guestCookie)).status,403);
    response=await http(url(guest.view,'stream','three'),'GET',null,guestCookie,origin,{Range:'bytes=0-63'});
    assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,64);
    assert.equal((await http(url(guest.view,'stream','three'),'GET',null,bCookie)).status,403);
    response=await http(url(guest.view,'cover','one-cover'),'GET',null,guestCookie);assert.equal(response.status,200);await response.arrayBuffer();
    assert.equal((await http(url(guest.view,'cover','unseen'),'GET',null,guestCookie)).status,403);
    const version=guest.view.music.version;assert.equal((await act(guest,'pause',{version})).ok,true);assert.equal(a.view.music.paused,true);
    assert.equal((await http(url(guest.view,'stream','three'),'GET',null,guestCookie)).status,403);
    assert.match((await act(guest,'seek',{version,position:10})).error,/已更新/);
    assert.equal((await act(guest,'seek',{version:guest.view.music.version,position:12})).ok,true);assert.equal(a.view.music.position,12);
    assert.match((await act(guest,'permissions',{permissions:{skip:false}})).error,/房主/);
    await act(a,'permissions',{permissions:{reorder:false}});
    assert.match((await act(guest,'add',{id:'short',position:'next'})).error,/未开放/);
    assert.match((await act(guest,'add',{id:'two',position:'next'})).error,/未开放/);
    await act(a,'permissions',{permissions:{reorder:true}});
    assert.equal((await act(a,'permissions',{permissions:{skip:false,reorder:false,remove:false,add:false,mode:false}})).ok,true);
    for(const [action,p] of [['next',{version:guest.view.music.version}],['reorder',{itemId:id,to:'down'}],['remove',{itemId:id}],['add',{id:'two'}],['addBatch',{playlistId:'playlist'}],['mode',{mode:'repeat-one'}]])assert.match((await act(guest,action,p)).error,/未开放/);
    assert.match((await emit(guest,'music:browse',{kind:'random'})).error,/未开放/);
    // Global creation switch does not remove or change existing rooms.
    assert.equal((await http('/api/admin/settings/rooms/music-room','PUT',{enabled:false},admin)).status,200);
    assert.match((await create(b,{creationPassword:'4321'})).error,/关闭/);
    assert.equal((await emit(guest,'chat:send',{text:'聊天正常'})).ok,true);
    assert.equal((await emit(guest,'voice:join')).ok,true);
    await emit(a,'room:leave');assert.equal(guest.view.hostId,guest.view.selfId);
    assert.equal((await act(guest,'next',{version:guest.view.music.version})).ok,true);
    assert.equal(guest.view.music.current.id,'three');
    assert.equal((await emit(guest,'music:lyrics',{id:'three'})).lyrics,null);
    assert.equal((await http(streamUrl,'GET',null,guestCookie)).status,403);
    await act(guest,'permissions',{permissions:{add:true,skip:true}});
    await act(guest,'add',{id:'short'});
    await act(guest,'next',{version:guest.view.music.version});assert.equal(guest.view.music.current.id,'two');
    assert.deepEqual((await emit(guest,'music:lyrics',{id:'two'})).lyrics,{synced:false,lines:[{text:'普通测试歌词',start:null},{text:'没有时间轴',start:null}]});
    await act(guest,'next',{version:guest.view.music.version});assert.equal(guest.view.music.current.id,'short');
    await delay(1250);assert.equal(guest.view.music.current,null);
    // Room-wide playback modes use the same authoritative timer as sequential play.
    assert.equal((await act(guest,'add',{id:'short'})).ok,true);
    assert.equal((await act(guest,'mode',{mode:'repeat-one'})).ok,true);
    const loopVersion=guest.view.music.version;
    await delay(1250);
    assert.equal(guest.view.music.current.id,'short');assert.ok(guest.view.music.version>loopVersion);
    await act(guest,'add',{id:'one'});
    await act(guest,'next',{version:guest.view.music.version}); // manual skip is not blocked by repeat-one
    assert.equal(guest.view.music.current.id,'one');
    await act(guest,'mode',{mode:'repeat-all'});
    await act(guest,'add',{id:'short'});
    await act(guest,'next',{version:guest.view.music.version});
    assert.equal(guest.view.music.current.id,'short');
    assert.equal(guest.view.music.queue[0].id,'one');
    await delay(1250);assert.equal(guest.view.music.current.id,'one');
    assert.equal(guest.view.music.queue[0].id,'short');
    await act(guest,'previous',{version:guest.view.music.version});
    assert.equal(guest.view.music.current.id,'short');
    assert.equal(guest.view.music.queue.length,1);
    assert.equal(guest.view.music.queue[0].id,'one');
    await act(guest,'mode',{mode:'random'});
    await act(guest,'remove',{itemId:guest.view.music.queue[0].itemId});
    await act(guest,'next',{version:guest.view.music.version});
    for(let i=0;i<30&&!guest.view.music.current;i++)await delay(30);
    assert.ok(guest.view.music.current);
    assert.equal(guest.view.music.current.requestedBy,'随机续播');
    await act(guest,'mode',{mode:'off'});
    await act(guest,'next',{version:guest.view.music.version});
    assert.equal(guest.view.music.current,null);
    assert.equal((await act(guest,'addBatch',{albumId:'travel'})).ok,true);
    assert.equal(guest.view.music.current.id,'one');assert.equal(guest.view.music.queue[0].id,'three');
    // After a song has played, requesting it again is legitimate. Stepping
    // back through history must remove the newer queue copy (a different itemId).
    await act(guest,'next',{version:guest.view.music.version});
    assert.equal((await act(guest,'add',{id:'one'})).ok,true);
    await act(guest,'previous',{version:guest.view.music.version});
    assert.equal(guest.view.music.current.id,'one');
    assert.deepEqual(guest.view.music.queue.map(t=>t.id),['three']);

    // Ordinary game/voice room remain separate.
    const ordinary=await emit(b,'room:create',{game:'gomoku',name:'棋友'});assert.equal(ordinary.ok,true);assert.equal(ordinary.room.music,undefined);
    assert.match((await act(b,'add',{id:'one'})).error,/音乐房/);
    assert.match((await emit(b,'room:game',{game:'music-room'})).error,/音乐房/);
    await emit(b,'room:leave');
    const voice=await emit(b,'room:create',{game:'voice-room',name:'语音好友'});assert.equal(voice.ok,true);assert.deepEqual(voice.room.seats,[]);
    assert.equal(voice.room.music,undefined);
    assert.equal((await emit(b,'voice:join')).ok,true);
    await emit(guest,'room:leave');
    assert.equal((await http(url(joined.room,'cover','one-cover'),'GET',null,guestCookie)).status,403);
    const stats=await (await http('/api/admin/settings','GET',null,admin)).json();assert.equal(stats.stats.musicRooms,0);
    // Clear creation password without revealing its hash, then allow a new public room.
    response=await http('/api/admin/settings/rooms/music-room','PUT',{enabled:true,clearPassword:true},admin);
    assert.equal((await response.json()).rooms['music-room'].passwordRequired,false);
    await emit(b,'room:leave');
    const publicRoom=await create(b,{inviteOnly:false});assert.equal(publicRoom.ok,true);
    const list=await emit(a,'room:list',{game:'music-room'});assert.equal(list.rooms[0].seats,3);
    assert.equal(list.rooms[0].music,null);
    assert.equal((await act(b,'add',{id:'one'})).ok,true);
    const listedPlaying = (await emit(a,'room:list',{game:'music-room'})).rooms[0];
    assert.deepEqual(listedPlaying.music, {title:b.view.music.current.title,artist:b.view.music.current.artist,paused:false});
    assert.equal(listedPlaying.music.id,undefined);
    assert.equal(listedPlaying.musicAccess,undefined);
    const transportAccess=b.view.musicAccess;
    // A broken transport keeps the same timeline/key for a short reconnect;
    // an explicit namespace disconnect below still pauses/revokes as before.
    b.io.engine.close();
    await delay(80);
    assert.equal((await http('/api/music/'+publicRoom.room.code+'/stream?'+new URLSearchParams({id:'one',key:transportAccess}),'GET',null,bCookie)).status,403);
    const transportResumed=await client(bCookie);
    const transportRoom=await emit(transportResumed,'room:join',{code:publicRoom.room.code,token:publicRoom.token});
    assert.equal(transportRoom.ok,true);assert.equal(transportRoom.room.music.paused,false);
    assert.equal(transportRoom.room.musicAccess,transportAccess);
    const oldAccess=transportRoom.room.musicAccess;
    transportResumed.disconnect();await delay(50);
    const resumed=await client(bCookie);
    const restoredRoom=await emit(resumed,'room:join',{code:publicRoom.room.code,token:publicRoom.token});
    assert.equal(restoredRoom.ok,true);assert.equal(restoredRoom.room.music.paused,true);
    assert.equal(restoredRoom.room.music.current.id,'one');assert.notEqual(restoredRoom.room.musicAccess,oldAccess);
    response=await http('/api/admin/settings/music','PUT',{bitrate:128},admin);assert.equal(response.status,200);
    await delay(30);assert.equal(resumed.view.music.current,null);assert.notEqual(resumed.view.musicAccess,restoredRoom.room.musicAccess);
    // An explicitly joined listener gets a bounded, current-song-only
    // background lease, not authorization to browse the music library.
    assert.equal((await emit(resumed,'music:listen',{listening:true})).ok,true);
    assert.equal((await act(resumed,'add',{id:'short'})).ok,true);
    assert.equal((await act(resumed,'add',{id:'one'})).ok,true);
    const backgroundKey=resumed.view.musicAccess;
    const bgUrl=id=>'/api/music/'+publicRoom.room.code+'/stream?'+new URLSearchParams({id,key:backgroundKey});
    resumed.io.engine.close();await delay(80);
    assert.equal((await http(bgUrl('short'),'GET',null,bCookie,origin,{Range:'bytes=0-63'})).status,206);
    assert.equal((await http(bgUrl('short'),'GET',null,aCookie,origin,{Range:'bytes=0-63'})).status,403);
    assert.equal((await http(bgUrl('one'),'GET',null,bCookie,origin,{Range:'bytes=0-63'})).status,403);
    assert.equal((await http('/api/music/'+publicRoom.room.code+'/cover?'+new URLSearchParams({id:'one-cover',key:backgroundKey}),'GET',null,bCookie)).status,403);
    await delay(1050);
    assert.equal((await http(bgUrl('one'),'GET',null,bCookie,origin,{Range:'bytes=0-63'})).status,206);
    assert.equal((await http(bgUrl('short'),'GET',null,bCookie,origin,{Range:'bytes=0-63'})).status,403);
    const backgroundResume=await client(bCookie);
    const backgroundRoom=await emit(backgroundResume,'room:join',{code:publicRoom.room.code,token:publicRoom.token});
    assert.equal(backgroundRoom.room.music.current.id,'one');
    assert.equal(backgroundRoom.room.musicAccess,backgroundKey);
    assert.equal(backgroundRoom.room.music.paused,false);
    await emit(backgroundResume,'room:leave');
    assert.equal((await http(bgUrl('one'),'GET',null,bCookie)).status,403);
    const expiryRoom=await create(backgroundResume,{inviteOnly:false});
    assert.equal(expiryRoom.ok,true);
    assert.equal((await act(backgroundResume,'add',{id:'one'})).ok,true);
    assert.equal((await emit(backgroundResume,'music:listen',{listening:true})).ok,true);
    const expiryUrl='/api/music/'+expiryRoom.room.code+'/stream?'+new URLSearchParams({id:'one',key:expiryRoom.room.musicAccess});
    backgroundResume.io.engine.close();await delay(80);
    assert.equal((await http(expiryUrl,'GET',null,bCookie,origin,{Range:'bytes=0-63'})).status,206);
    // This fixture uses a 2-second member reconnect window, so the longer
    // background authorization must never outlive it.
    await delay(2050);
    assert.equal((await http(expiryUrl,'GET',null,bCookie)).status,403);
  } finally {
    sockets.forEach(s=>s.disconnect());if(app)await app.io.close();await fixture.close();await rm(dir,{recursive:true,force:true});
  }
});
