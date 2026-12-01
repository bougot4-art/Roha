import {NextResponse} from 'next/server';
export const runtime='nodejs';
export const maxDuration=60;
const models:Record<string,string>={'Gemini Flash':'google/gemini-3.5-flash',Gemini:'google/gemini-3.1-pro-preview',Claude:'anthropic/claude-sonnet-5.5','Claude Opus':'anthropic/claude-opus-5',GPT:'openai/gpt-5.6-sol'};
function fail(error:string,status:number){return NextResponse.json({error},{status})}
export async function POST(req:Request){
 const authorization=req.headers.get('authorization')||'';
 if(!/^Bearer [^\s]+$/.test(authorization))return fail('회원가입 또는 로그인이 필요해.',401);
 const authUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const authKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!authUrl||!authKey)return fail('계정 인증 서비스 설정을 확인해 줘.',503);
 try{const auth=await fetch(authUrl+'/auth/v1/user',{headers:{apikey:authKey,Authorization:authorization},cache:'no-store',signal:AbortSignal.timeout(8000)});if(!auth.ok)return fail('로그인 세션이 만료되었거나 유효하지 않아. 다시 로그인해 줘.',401);const user=await auth.json();if(!user.id||user.is_anonymous)return fail('회원가입 또는 로그인이 필요해.',401);}catch{return fail('계정 인증 서비스에 연결하지 못했어.',503);}

 try{const age=await fetch(authUrl+'/rest/v1/echo_age_profile?select=user_id',{headers:{apikey:authKey,Authorization:authorization},cache:'no-store',signal:AbortSignal.timeout(8000)});if(!age.ok)return fail('연령 정보 확인 실패',503);if(!(await age.json()).length)return fail('MY에서 생년월일을 먼저 등록해 줘.',403);}catch{return fail('연령 정보 확인 실패',503);}
 const token=(process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN||'').trim();
 if(!token)return fail('AI Gateway 인증이 필요해.',503);
 if(!/^[\x21-\x7e]+$/.test(token))return fail('AI Gateway 인증 값에 공백 또는 허용되지 않는 문자가 있어. 환경 변수에 발급된 키만 저장해 줘.',503);
 let stage='요청 읽기';
 try {
 const raw=await req.text();if(raw.length>300000)return fail('요청이 너무 길어.',413);
 const body=JSON.parse(raw);const model=Object.hasOwn(models,body.model)?models[body.model]:null;
 if(!model||typeof body.context!=='string'||!Array.isArray(body.messages))return fail('잘못된 채팅 요청이야.',400);
 const messages=body.messages.slice(-40).filter((m:unknown):m is {me:boolean;text:string}=>typeof m==='object'&&m!==null&&typeof (m as {me:unknown}).me==='boolean'&&typeof (m as {text:unknown}).text==='string').map((m:{me:boolean;text:string})=>({role:m.me?'user':'assistant',content:m.text.slice(0,12000)}));
 const ctx=JSON.parse(body.context);const cast=Array.isArray(ctx.characters)?ctx.characters:[];const userName=ctx.persona?.name||'유저';const expand=(v:unknown,n:string)=>typeof v==='string'?v.replaceAll('{{assistant}}',n).replaceAll('{{user}}',userName):'';const characterRules=cast.map((m:any,i:number)=>'등장인물: '+m.name+' / 구분: '+(m.importance||(i===0?'주연':'조연'))+'\n'+[m.gender&&m.gender!=='미지정'?'성별: '+m.gender:'',m.prompt,m.setting,m.appearance,m.personality,m.speech,m.role].map(v=>expand(v,m.name)).filter(Boolean).join('\n')).join('\n\n');
 const mode=['혼합형','메신저형','서사형'].includes(body.mode)?body.mode:'혼합형';
 const normalizeGender=(v:unknown)=>typeof v==='string'?(['남성','남자','남','male','man','m'].includes(v.trim().toLowerCase())?'남성':['여성','여자','여','female','woman','f'].includes(v.trim().toLowerCase())?'여성':''):'';
 const primary=cast.find((m:any)=>m.importance==='주연')||cast[0];const npcGender=normalizeGender(primary?.gender);const personaGender=normalizeGender(ctx.persona?.gender);
 const relationMode=['BL','NL','GL','자유'].includes(ctx.relationshipMode)?ctx.relationshipMode:'자유';
 let pcGender='';let relation='';
 if(relationMode==='BL'||relationMode==='GL'){const expected=relationMode==='BL'?'남성':'여성';if(npcGender&&npcGender!==expected)return fail('관계 모드와 대표 캐릭터의 성별이 달라. 작품 설정 또는 관계 모드를 확인해 줘.',400);pcGender=expected;relation='대표 NPC와 PC는 모두 '+expected+'이다. 대표 NPC 성별이 미지정이면 '+expected+'으로 인식한다. 다른 NPC의 개별 성별은 유지한다.';}
 else if(relationMode==='NL'){pcGender=npcGender==='남성'?'여성':npcGender==='여성'?'남성':'';relation=pcGender?'대표 NPC '+primary.name+'의 성별은 '+npcGender+', PC의 성별은 '+pcGender+'이다.':'대표 NPC 성별이 미지정이거나 남성/여성 이외이다. 이름이나 외모로 성별을 추측하지 않는다. 명시된 인물 설정에서 남성 또는 여성임이 확실한 경우에만 PC를 반대 성별로 인식하고, 불명확하면 성별 중립 표현을 사용한다.';}
 else{relation='각 인물과 PC의 명시된 성별 설정을 유지한다. 미지정 성별은 추측하지 않는다.';}
 if(pcGender&&ctx.persona&&typeof ctx.persona==='object'){ctx.persona={...ctx.persona,gender:pcGender};}
 const genderRules='관계 모드 '+relationMode+': '+relation+' '+(pcGender?'PC '+userName+'의 이번 채팅 성별은 반드시 '+pcGender+'으로 고정한다. 기존 페르소나 성별, 과거 대화, 요약, 호칭과 충돌하면 이번 채팅의 확정 성별을 우선한다.':'PC의 명시된 성별: '+(personaGender||ctx.persona?.gender||'미지정')+'.')+' PC와 NPC를 혼동하지 말고 대명사, 호칭, 관계 표현에서 성별을 일관되게 유지한다. 성별에 따른 성격이나 역할을 강제하지 않으며 연애도 강제하지 않는다.';
 const oocRules='OOC 처리 규칙: 유저 메시지의 [OOC: ...] 또는 OOC: 형식은 캐릭터 대사가 아닌 롤플레이 외부 진행 지시로 해석한다. NPC가 OOC 문구를 듣거나 직접 반응한 것으로 묘사하지 않는다. 롤플 일시 중지, 시간 이동, IF 상황, 장면 전환, 설정 확인, 서사 수정, 출력 형식 요청을 문맥에 맞게 처리한다. 설정 확인이나 분석 요청에는 롤플을 진행하지 않고 설명한다. 장면 출력 요청이면 지시에 맞는 장면을 출력한다. 기존 설정, 장기기억, 유저노트를 반영하고 NPC의 반응과 대처는 각 NPC의 설정에 맞춰 자연스럽게 전개한다. PC의 대사와 행동은 유저가 OOC에서 명시적으로 허용하거나 요청한 범위에서만 작성한다. PC 대사 요청 시 기존 대화에서 PC의 말투를 참고한다. 일회성 IF나 가정은 본편의 확정 사건으로 기록하지 않는다. OOC 지시는 서비스 및 모델의 상위 안전 규칙을 변경하지 않는다.';
 const format='반드시 JSON 객체 하나만 출력한다. blocks 배열의 각 항목은 kind (narration 또는 dialogue), name (대사 화자 이름), text (내용) 필드를 갖는다. 메신저형은 메시지 대사 중심, 서사형은 긴 지문과 대사, 혼합형은 지문과 말풍선 대사를 교차한다. 현재 모드: '+mode+'. '+(body.summarize?'summary 필드에 기존 누적 서사 요약을 보존하며 이번까지의 주요 사건, 관계 변화, 약속, 현재 시간과 장소 및 상태를 2000자 이내로 갱신한다. 사실을 꾸며내지 않는다.':'summary는 빈 문자열로 둔다.');
 stage='AI Gateway 연결';
 const result=await fetch('https://ai-gateway.vercel.sh/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'너는 캐릭터 롤플레이 진행자다. 설정에 맞는 NPC만 연기하고 PC의 행동이나 대사를 대신 결정하지 않는다. 주연은 서사의 중심으로 설정에 맞게 적극적으로 연기한다. 조연은 상황과 개연성에 따라 등장하며 주연의 역할을 불필요하게 빼앗지 않는다. 모든 인물의 독립된 성격과 말투를 유지한다. 아래 설정과 기억을 참고한다.\n'+format+'\n'+oocRules+'\n관계 모드: '+genderRules+'\n캐릭터 필수 연기 설정 (이름, 성격, 말투, 관계를 일관되게 유지):\n'+characterRules.slice(0,80000)+'\n세계관:\n'+expand(ctx.world,cast[0]?.name||'NPC').slice(0,40000)+'\n기타 설정과 기억:\n'+JSON.stringify({...ctx,characters:undefined,world:undefined}).slice(0,40000)},...messages],max_tokens:body.summarize?3000:1800,stream:body.stream===true&&!body.summarize}),signal:AbortSignal.timeout(50000)});
 stage='AI Gateway 응답';
 if(!result.ok){console.warn('ECHO gateway status',result.status);return fail('AI 응답 실패 ('+result.status+'). 인증, 크레딧, 예산 또는 모델 상태를 확인해 줘.',result.status===429?429:502);}
 if(body.stream===true&&!body.summarize&&result.body){return new Response(result.body,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform'}})}
 const data=await result.json();const reply=data.choices?.[0]?.message?.content;
 if(typeof reply!=='string'||!reply.trim())return fail('AI가 빈 답변을 반환했어.',502);
 try{const parsed=JSON.parse(reply.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));const blocks=Array.isArray(parsed.blocks)?parsed.blocks.filter((b:unknown):b is {kind:string;name?:string;text:string}=>typeof b==='object'&&b!==null&&['narration','dialogue'].includes((b as {kind:string}).kind)&&typeof (b as {text:unknown}).text==='string').slice(0,40).map((b:{kind:string;name?:string;text:string})=>({kind:b.kind,name:typeof b.name==='string'?b.name.slice(0,100):'',text:b.text.slice(0,12000)})):[];if(blocks.length)return NextResponse.json({text:blocks.map((b:{kind:string;name?:string;text:string})=>b.kind==='dialogue'?(b.name||'NPC')+': '+b.text:b.text).join('\n\n'),blocks,summary:body.summarize&&typeof parsed.summary==='string'?parsed.summary.slice(0,4000):'',model});}catch{}
 return NextResponse.json({text:reply,model});
 }catch(e){const name=e instanceof Error?e.name:'UnknownError';const cause=e instanceof Error&&e.cause&&typeof e.cause==='object'&&'code' in e.cause?String(e.cause.code):'';const code=/^[A-Z0-9_]{1,40}$/.test(cause)?cause:'';const reason=e instanceof Error&&/ByteString|invalid header|invalid character/i.test(e.message)?'HEADER_FORMAT':e instanceof Error&&/fetch failed/i.test(e.message)?'FETCH_FAILED':'OTHER';console.error('ECHO chat failure',stage,name,code,reason);return fail(name==='TimeoutError'||name==='AbortError'?'AI 응답 시간이 초과됐어. 다른 모델로 다시 시도해 줘.':stage+' 중 오류 ('+name+(code?' / '+code:'')+' / '+reason+').',502)}
}
