'use client';
import {useState,useEffect} from 'react';
import {cache,flushCache} from './cache';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export default function Account({onIdentity,onAgeReady}:{onIdentity?:(id:string)=>void,onAgeReady?:(ready:boolean)=>void}){
const [email,E]=useState(''),[password,P]=useState(''),[signup,S]=useState(false),[user,U]=useState(''),[token,T]=useState(''),[notice,N]=useState(''),[busy,B]=useState(false);
useEffect(()=>{const q=new URLSearchParams(location.search);const code=q.get('code');const verifier=sessionStorage.getItem('echo-pkce');if(code&&verifier&&url&&key){sessionStorage.removeItem('echo-pkce');q.delete('code');history.replaceState(null,'',location.pathname+(q.size?'?'+q.toString():''));B(true);fetch(url+'/auth/v1/token?grant_type=pkce',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({auth_code:code,code_verifier:verifier})}).then(async r=>{const d=await r.json();if(!r.ok||!d.access_token)throw Error('소셜 인증 실패. 다시 시도해 줘.');sessionStorage.setItem('echo-auth-token',d.access_token);T(d.access_token);onIdentity?.(d.user?.id||'');U(d.user?.email||'Google 계정');N('로그인 완료')}).catch(()=>N('소셜 인증 실패. 다시 시도해 줘.')).finally(()=>B(false));return}const t=sessionStorage.getItem('echo-auth-token');if(!t||!url||!key)return;fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+t}}).then(async r=>{if(!r.ok){sessionStorage.removeItem('echo-auth-token');return}const u=await r.json();U(u.email||'');T(t);onIdentity?.(u.id||'')}).catch(()=>N('계정 확인에 실패했어.'))},[]);
async function social(provider:'google'){if(!url||!key){N('서버 연결 설정을 확인해 줘.');return}try{const verifier=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const challenge=btoa(String.fromCharCode(...hash)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');sessionStorage.setItem('echo-pkce',verifier);location.assign(url+'/auth/v1/authorize?'+new URLSearchParams({provider,redirect_to:location.origin,code_challenge:challenge,code_challenge_method:'s256'}))}catch{N('소셜 로그인 시작 실패')}}
async function submit(e:React.FormEvent){e.preventDefault();if(!url||!key){N('서버 연결 설정을 확인해 줘.');return}B(true);N('');try{const r=await fetch(url+'/auth/v1/'+(signup?'signup':'token?grant_type=password'),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password})});const d=await r.json();if(!r.ok)throw Error('인증 실패: 이메일, 비밀번호 또는 인증 상태를 확인해 줘.');if(d.access_token){sessionStorage.setItem('echo-auth-token',d.access_token);T(d.access_token);U(d.user?.email||email);N('로그인 완료')}else N('인증 이메일을 확인한 후 로그인해 줘.');P('')}catch(e){N(e instanceof Error?e.message:'연결 실패')}finally{B(false)}}
async function logout(){if(!url||!key)return;B(true);try{const r=await fetch(url+'/auth/v1/logout',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token}});if(!r.ok)N('서버 로그아웃 확인 실패. 이 브라우저의 세션은 제거했어.');else N('로그아웃 완료')}catch{N('서버 연결 실패. 이 브라우저의 세션은 제거했어.')}finally{sessionStorage.removeItem('echo-auth-token');T('');U('');onIdentity?.('');B(false)}}

const [birth,Birth]=useState(''),[age,Age]=useState<{birth_date:string,verified_adult:boolean}|null>(null),[ageLoaded,AgeLoaded]=useState(false);
useEffect(()=>{Age(null);AgeLoaded(false);Birth('');if(!token||!url||!key)return;let active=true;fetch(url+'/rest/v1/echo_age_profile?select=birth_date,verified_adult',{headers:{apikey:key,Authorization:'Bearer '+token}}).then(async r=>{if(!r.ok)throw Error();const rows=await r.json();if(active){Age(rows[0]||null);AgeLoaded(true)}}).catch(()=>{if(active)N('생년월일 조회 실패')});return()=>{active=false}},[token]);
useEffect(()=>{onAgeReady?.(!!token&&ageLoaded&&!!age)},[token,ageLoaded,age,onAgeReady]);
async function registerBirth(e:React.FormEvent){e.preventDefault();if(!url||!key||!token||!birth)return;B(true);try{const headers={apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'};const u=await fetch(url+'/auth/v1/user',{headers});if(!u.ok)throw Error();const id=(await u.json()).id;const r=await fetch(url+'/rest/v1/echo_age_profile',{method:'POST',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({user_id:id,birth_date:birth})});if(!r.ok)throw Error();Age((await r.json())[0]);N('생년월일 등록 완료')}catch{N('생년월일 등록 실패 · 다시 확인해 줘.')}finally{B(false)}}
const syncKeys=['echo-characters','echo-logs','echo-profile','echo-library','echo-personas','echo-notes','echo-memories','echo-work-drafts','echo-chat-modes','echo-stories','echo-relationship-modes'];
const [status,SS]=useState('연결 확인 중');
useEffect(()=>{
if(!token||!url||!key)return;
let stop=false,working=false,blocked=false,rev:number|null=null,base='',owner='',ready=false;
const headers={apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'};
const snap=()=>Object.fromEntries(syncKeys.map(k=>[k,cache.getItem(k)]));
async function tick(){
if(stop||working||blocked)return;working=true;
try{
if(!owner){const r=await fetch(url+'/auth/v1/user',{headers});if(!r.ok)throw Error('로그인 만료');owner=(await r.json()).id;if(!owner)throw Error('계정 확인 실패')}
if(stop)return;
const endpoint=url+'/rest/v1/account_sync?user_id=eq.'+encodeURIComponent(owner);
if(!ready){
const r=await fetch(endpoint+'&select=payload,revision',{headers});if(!r.ok)throw Error('서버 조회 실패');
const row=(await r.json())[0];if(stop)return;
const local=snap(),previous=cache.getItem('echo-sync-owner');
if(previous&&previous!==owner){blocked=true;SS('다른 계정의 로컬 데이터 감지 · 저장 중지');return}
if(row){
rev=Number(row.revision);const remote=Object.fromEntries(syncKeys.map(k=>[k,row.payload[k]??null]));
base=JSON.stringify(remote);
if(base!==JSON.stringify(local)){
if(previous===owner&&sessionStorage.getItem('echo-sync-restored')!==owner+':'+rev&&!window.confirm('서버 데이터를 불러올까? 현재 데이터는 로컬에 백업돼.')){blocked=true;SS('동기화 보류');return}
for(const k of syncKeys){if(typeof remote[k]==='string')JSON.parse(remote[k])}
cache.setItem('echo-sync-backup-'+owner,JSON.stringify(local));
try{for(const k of syncKeys){if(typeof remote[k]==='string')cache.setItem(k,remote[k]);else cache.removeItem(k)}}catch(e){for(const k of syncKeys){const v=local[k];if(v===null)cache.removeItem(k);else cache.setItem(k,v)}throw e}
cache.setItem('echo-sync-owner',owner);sessionStorage.setItem('echo-sync-restored',owner+':'+rev);await flushCache();location.reload();return
}
}else if(!previous&&Object.values(local).some(v=>v!==null&&v!=='[]'&&v!=='{}')&&!window.confirm('기존 브라우저 데이터를 현재 계정에 저장할까?')){blocked=true;SS('데이터 이전 보류');return}
cache.setItem('echo-sync-owner',owner);ready=true;onIdentity?.(owner);
}
const payload=snap(),serialized=JSON.stringify(payload);if(serialized===base){SS('자동 저장 완료');return}
SS('자동 저장 중…');
const body={payload,revision:(rev??0)+1,updated_at:new Date().toISOString()};
const r=await fetch(rev===null?url+'/rest/v1/account_sync':endpoint+'&revision=eq.'+rev,{method:rev===null?'POST':'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(rev===null?{...body,user_id:owner}:body)});
if(stop)return;
if(r.status===409){blocked=true;SS('저장 충돌 · 로컬 데이터 보존');return}
if(!r.ok)throw Error('자동 저장 실패 · 재시도 예정');
const rows=await r.json();if(!rows.length){blocked=true;SS('저장 충돌 · 로컬 데이터 보존');return}
rev=Number(rows[0].revision);base=serialized;
const records=Object.entries(payload).map(([data_key,value])=>({user_id:owner,data_key,value,updated_at:new Date().toISOString()}));
const separated=await fetch(url+'/rest/v1/echo_account_data?on_conflict=user_id,data_key',{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(records)});if(!separated.ok){base='';throw Error('분리 저장 실패 · 원본 서버 데이터 보존')};sessionStorage.setItem('echo-sync-restored',owner+':'+rev);SS('자동 저장 완료');
}catch(e){if(!stop)SS(e instanceof Error?e.message:'자동 저장 실패')}finally{working=false}
}
const timer=window.setInterval(tick,3000);const first=window.setTimeout(tick,1000);return()=>{stop=true;clearInterval(timer);clearTimeout(first)};
},[token]);
return <section><h2>ECHO 계정</h2>{user?<><p>{user}</p><button disabled={busy} onClick={logout}>로그아웃</button></>:<form onSubmit={submit}><button type="button" disabled={busy} onClick={()=>social('google')} style={{background:"#fff",color:"#202124",width:"100%",marginBottom:12}}>Google 계정으로 계속하기</button><label>이메일<input type="email" autoComplete="email" required value={email} onChange={e=>E(e.target.value)}/></label><label>비밀번호<input type="password" autoComplete={signup?'new-password':'current-password'} required minLength={8} value={password} onChange={e=>P(e.target.value)}/></label><button disabled={busy}>{busy?'처리 중':signup?'회원가입':'로그인'}</button><button type="button" disabled={busy} onClick={()=>{S(!signup);N('')}}>{signup?'로그인으로 돌아가기':'새 계정 만들기'}</button></form>}<p role="status">{notice}</p>{user&&<div><h3>성인인증</h3>{!ageLoaded?<p>연령 정보 확인 중…</p>:age?<><p>생년월일 등록 완료</p><p>{Number(age.birth_date.slice(0,4))<=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()))-19?'성인 연령 기준 충족':'성인 연령 기준 미충족'}</p><p>{age.verified_adult?'본인확인 완료':'본인확인 미완료 · UNSAFE 잠금'}</p></>:<form onSubmit={registerBirth}><label>생년월일<input type="date" required min="1900-01-01" max={new Date().toISOString().slice(0,10)} value={birth} onChange={e=>Birth(e.target.value)}/></label><p>등록 후 직접 변경할 수 없어. 공개 프로필에는 표시되지 않아.</p><button disabled={busy}>생년월일 등록</button></form>}<h3>계정 데이터 동기화</h3><p role="status">{status}</p><p><small>자동 동기화 · 에코 지갑 제외</small></p></div>}</section>
}
