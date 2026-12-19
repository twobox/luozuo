import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, play } from './rules.js';
const act=(s,seat,type,index)=>play(s,seat,{type,id:s.id,version:s.version,index}).state;
test('围棋落子、提子和禁入点',()=>{let s=createState();s=act(s,'black','move',0);s=act(s,'white','move',181);s=act(s,'black','move',1);s=act(s,'white','move',180);s=act(s,'black','move',19);s=act(s,'white','move',200);s=act(s,'black','move',199);s=act(s,'white','move',220);s=act(s,'black','move',163);assert.equal(s.board[181],'white')});
test('双方停着结束并计分',()=>{let s=createState();s=act(s,'black','pass');const out=play(s,'white',{type:'pass',id:s.id,version:s.version});assert.equal(out.result.reason,'score');assert.equal(out.state.turn,null)});
test('悔棋恢复上一手',()=>{let s=createState();s=act(s,'black','move',0);const n=play(s,'white',{type:'undo',id:s.id,version:s.version}).state;assert.equal(n.board[0],null);assert.equal(n.turn,'white')});
