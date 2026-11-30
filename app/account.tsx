'use client';
import {useState,useEffect} from 'react';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export default function Account(){
const [email,E]=useState(''),[password,P]=useState(''),[signup,S]=useState(false),[user,U]=useState(''),[token,T]=useState(''),[notice,N]=useState(''),[busy,B]=useState(false);
useEffect(()=>{const q=new URLSearchParams(location.search);const code=q.get('code');const verifier=sessionStorage.getItem('echo-pkce');if(code&&verifier&&url&&key){sessionStorage.removeItem('echo-pkce');q.delete('code');history.replaceState(null,'',location.pathname+(q.size?'?'+q.toString():''));B(true);fetch(url+'/auth/v1/token?grant_type=pkce',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({auth_code:code,code_verifier:verifier})}).then(async r=>{const d=await r.json();if(!r.ok||!d.access_token)throw Error('소셜 인증 실패. 다시 시도해 줘.');sessionStorage.setItem('echo-auth-token',d.access_token);T(d.access_token);U(d.user?.email||'Google 계정');N('로그인 완료')}).catch(()=>N('소셜 인증 실패. 다시 시도해 줘.')).finally(()=>B(false));return}const t=sessionStorage.getItem('echo-auth-token');if(!t||!url||!key)return;fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+t}}).then(async r=>{if(!r.ok){sessionStorage.removeItem('echo-auth-token');return}const u=await r.json();U(u.email||'');T(t)}).catch(()=>N('계정 확인에 실패했어.'))},[]);
async function social(provider:'google'){if(!url||!key){N('서버 연결 설정을 확인해 줘.');return}try{const verifier=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const challenge=btoa(String.fromCharCode(...hash)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');sessionStorage.setItem('echo-pkce',verifier);location.assign(url+'/auth/v1/authorize?'+new URLSearchParams({provider,redirect_to:location.origin,code_challenge:challenge,code_challenge_method:'s256'}))}catch{N('소셜 로그인 시작 실패')}}
async function submit(e:React.FormEvent){e.preventDefault();if(!url||!key){N('서버 연결 설정을 확인해 줘.');return}B(true);N('');try{const r=await fetch(url+'/auth/v1/'+(signup?'signup':'token?grant_type=password'),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password})});const d=await r.json();if(!r.ok)throw Error('인증 실패: 이메일, 비밀번호 또는 인증 상태를 확인해 줘.');if(d.access_token){sessionStorage.setItem('echo-auth-token',d.access_token);T(d.access_token);U(d.user?.email||email);N('로그인 완료')}else N('인증 이메일을 확인한 후 로그인해 줘.');P('')}catch(e){N(e instanceof Error?e.message:'연결 실패')}finally{B(false)}}
async function logout(){if(!url||!key)return;B(true);try{const r=await fetch(url+'/auth/v1/logout',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token}});if(!r.ok)N('서버 로그아웃 확인 실패. 이 브라우저의 세션은 제거했어.');else N('로그아웃 완료')}catch{N('서버 연결 실패. 이 브라우저의 세션은 제거했어.')}finally{sessionStorage.removeItem('echo-auth-token');T('');U('');B(false)}}

const syncKeys=['echo-characters','echo-logs','echo-profile','echo-library','echo-personas','echo-notes','echo-memories','echo-work-drafts','echo-chat-modes','echo-stories','echo-relationship-modes'];
async function sync(direction:'upload'|'download'){
if(!url||!key||!token||busy)return;
B(true);
try{
const headers={apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'};
const identity=await fetch(url+'/auth/v1/user',{headers});
if(!identity.ok)throw Error('로그인이 만료됐어. 다시 로그인해 줘.');
const u=await identity.json();if(!u.id)throw Error('계정 확인 실패');
const endpoint=url+'/rest/v1/account_sync?user_id=eq.'+encodeURIComponent(u.id);
const r=await fetch(endpoint+'&select=payload,revision',{headers});if(!r.ok)throw Error('서버 데이터 조회 실패');
const rows=await r.json();const row=rows[0];
if(direction==='download'){
if(!row){N('서버에 저장된 데이터가 없어. 먼저 서버 저장을 해 줘.');return}
if(!window.confirm('현재 브라우저 데이터를 서버 데이터로 교체할까? 기존 데이터는 이 브라우저에 백업돼.'))return;
const backup=Object.fromEntries(syncKeys.map(k=>[k,localStorage.getItem(k)]));
localStorage.setItem('echo-sync-backup-'+u.id,JSON.stringify(backup));
try{for(const k of syncKeys){const v=row.payload[k];if(typeof v==='string'){JSON.parse(v);localStorage.setItem(k,v)}else localStorage.removeItem(k)}}catch(e){for(const k of syncKeys){const v=backup[k];if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}throw e}
location.reload();return;
}
if(!window.confirm(row?'기존 서버 데이터를 현재 브라우저 데이터로 교체할까? 다른 기기의 변경 내용이 사라질 수 있어.':'현재 브라우저 데이터를 이 계정에 저장할까?'))return;
const payload=Object.fromEntries(syncKeys.map(k=>[k,localStorage.getItem(k)]));
const body={payload,revision:row?Number(row.revision)+1:1,updated_at:new Date().toISOString()};
const result=await fetch(row?endpoint+'&revision=eq.'+encodeURIComponent(row.revision):url+'/rest/v1/account_sync',{method:row?'PATCH':'POST',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(row?body:{...body,user_id:u.id})});
if(!result.ok)throw Error('서버 저장 실패. 기존 데이터는 유지돼.');
const saved=await result.json();if(!saved.length)throw Error('다른 기기에서 데이터가 변경됐어. 다시 확인해 줘.');
N('서버 저장 완료');
}catch(e){N(e instanceof Error?e.message:'동기화 실패')}finally{B(false)}
}
return <section><h2>ECHO 계정</h2>{user?<><p>{user}</p><button disabled={busy} onClick={logout}>로그아웃</button></>:<form onSubmit={submit}><button type="button" disabled={busy} onClick={()=>social('google')} style={{background:"#fff",color:"#202124",width:"100%",marginBottom:12}}>Google 계정으로 계속하기</button><label>이메일<input type="email" autoComplete="email" required value={email} onChange={e=>E(e.target.value)}/></label><label>비밀번호<input type="password" autoComplete={signup?'new-password':'current-password'} required minLength={8} value={password} onChange={e=>P(e.target.value)}/></label><button disabled={busy}>{busy?'처리 중':signup?'회원가입':'로그인'}</button><button type="button" disabled={busy} onClick={()=>{S(!signup);N('')}}>{signup?'로그인으로 돌아가기':'새 계정 만들기'}</button></form>}<p role="status">{notice}</p>{user&&<div><h3>계정 데이터 동기화</h3><button disabled={busy} onClick={()=>sync('upload')}>서버 저장</button> <button disabled={busy} onClick={()=>sync('download')}>서버 불러오기</button><p><small>수동 동기화 · 작품, 채팅, 프로필, 페르소나 및 기억을 저장해. 에코 지갑은 제외돼.</small></p></div>}</section>
}
