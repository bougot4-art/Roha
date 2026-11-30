import {NextResponse} from 'next/server';
export const runtime='nodejs';
export const maxDuration=60;
const models:Record<string,string>={'Gemini Flash':'google/gemini-3.5-flash',Gemini:'google/gemini-3.1-pro-preview',Claude:'anthropic/claude-sonnet-5.5','Claude Opus':'anthropic/claude-opus-5',GPT:'openai/gpt-5.6-sol'};
function fail(error:string,status:number){return NextResponse.json({error},{status})}
export async function POST(req:Request){
 const token=(process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN||'').trim();
 if(!token)return fail('AI Gateway 인증이 필요해.',503);
 if(!/^[\x21-\x7e]+$/.test(token))return fail('AI Gateway 인증 값에 공백 또는 허용되지 않는 문자가 있어. 환경 변수에 발급된 키만 저장해 줘.',503);
 let stage='요청 읽기';
 try {
 const raw=await req.text();if(raw.length>300000)return fail('요청이 너무 길어.',413);
 const body=JSON.parse(raw);const model=Object.hasOwn(models,body.model)?models[body.model]:null;
 if(!model||typeof body.context!=='string'||!Array.isArray(body.messages))return fail('잘못된 채팅 요청이야.',400);
 const messages=body.messages.slice(-40).filter((m:unknown):m is {me:boolean;text:string}=>typeof m==='object'&&m!==null&&typeof (m as {me:unknown}).me==='boolean'&&typeof (m as {text:unknown}).text==='string').map((m:{me:boolean;text:string})=>({role:m.me?'user':'assistant',content:m.text.slice(0,12000)}));
 const ctx=JSON.parse(body.context);const cast=Array.isArray(ctx.characters)?ctx.characters:[];const userName=ctx.persona?.name||'유저';const expand=(v:unknown,n:string)=>typeof v==='string'?v.replaceAll('{{assistant}}',n).replaceAll('{{user}}',userName):'';const characterRules=cast.map((m:any)=>'등장인물: '+m.name+'\n'+[m.gender&&m.gender!=='미지정'?'성별: '+m.gender:'',m.prompt,m.setting,m.appearance,m.personality,m.speech,m.role].map(v=>expand(v,m.name)).filter(Boolean).join('\n')).join('\n\n');
 const mode=['혼합형','메신저형','서사형'].includes(body.mode)?body.mode:'혼합형';
 const relationRules:Record<string,string>={BL:'남성 간 로맨스 중심',NL:'남성과 여성 간 로맨스 중심',GL:'여성 간 로맨스 중심',자유:'성별 조합 제한 없음'};const relation=Object.hasOwn(relationRules,ctx.relationshipMode)?relationRules[ctx.relationshipMode]:relationRules.자유;
 const format='반드시 JSON 객체 하나만 출력한다. blocks 배열의 각 항목은 kind (narration 또는 dialogue), name (대사 화자 이름), text (내용) 필드를 갖는다. 메신저형은 메시지 대사 중심, 서사형은 긴 지문과 대사, 혼합형은 지문과 말풍선 대사를 교차한다. 현재 모드: '+mode+'. '+(body.summarize?'summary 필드에 기존 누적 서사 요약을 보존하며 이번까지의 주요 사건, 관계 변화, 약속, 현재 시간과 장소 및 상태를 2000자 이내로 갱신한다. 사실을 꾸며내지 않는다.':'summary는 빈 문자열로 둔다.');
 stage='AI Gateway 연결';
 const result=await fetch('https://ai-gateway.vercel.sh/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'너는 캐릭터 롤플레이 진행자다. 설정에 맞는 NPC만 연기하고 PC의 행동이나 대사를 대신 결정하지 않는다. 여러 등장인물은 상황에 맞게 자연스럽게 등장시킨다. 아래 설정과 기억을 참고한다.\n'+format+'\n관계 모드: '+relation+'. 지정된 성별과 페르소나를 존중하고, 관계 모드에 맞는 로맨스 가능성을 반영하되 기존 성별, 성격, 관계를 임의 변경하거나 연애를 강제하지 않는다. 설정이 충돌하면 기존 인물 설정을 유지한다.\n캐릭터 필수 연기 설정 (이름, 성격, 말투, 관계를 일관되게 유지):\n'+characterRules.slice(0,80000)+'\n세계관:\n'+expand(ctx.world,cast[0]?.name||'NPC').slice(0,40000)+'\n기타 설정과 기억:\n'+JSON.stringify({...ctx,characters:undefined,world:undefined}).slice(0,40000)},...messages],max_tokens:body.summarize?3000:1800,stream:body.stream===true&&!body.summarize}),signal:AbortSignal.timeout(50000)});
 stage='AI Gateway 응답';
 if(!result.ok){console.warn('ECHO gateway status',result.status);return fail('AI 응답 실패 ('+result.status+'). 인증, 크레딧, 예산 또는 모델 상태를 확인해 줘.',result.status===429?429:502);}
 if(body.stream===true&&!body.summarize&&result.body){return new Response(result.body,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform'}})}
 const data=await result.json();const reply=data.choices?.[0]?.message?.content;
 if(typeof reply!=='string'||!reply.trim())return fail('AI가 빈 답변을 반환했어.',502);
 try{const parsed=JSON.parse(reply.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));const blocks=Array.isArray(parsed.blocks)?parsed.blocks.filter((b:unknown):b is {kind:string;name?:string;text:string}=>typeof b==='object'&&b!==null&&['narration','dialogue'].includes((b as {kind:string}).kind)&&typeof (b as {text:unknown}).text==='string').slice(0,40).map((b:{kind:string;name?:string;text:string})=>({kind:b.kind,name:typeof b.name==='string'?b.name.slice(0,100):'',text:b.text.slice(0,12000)})):[];if(blocks.length)return NextResponse.json({text:blocks.map((b:{kind:string;name?:string;text:string})=>b.kind==='dialogue'?(b.name||'NPC')+': '+b.text:b.text).join('\n\n'),blocks,summary:body.summarize&&typeof parsed.summary==='string'?parsed.summary.slice(0,4000):'',model});}catch{}
 return NextResponse.json({text:reply,model});
 }catch(e){const name=e instanceof Error?e.name:'UnknownError';const cause=e instanceof Error&&e.cause&&typeof e.cause==='object'&&'code' in e.cause?String(e.cause.code):'';const code=/^[A-Z0-9_]{1,40}$/.test(cause)?cause:'';const reason=e instanceof Error&&/ByteString|invalid header|invalid character/i.test(e.message)?'HEADER_FORMAT':e instanceof Error&&/fetch failed/i.test(e.message)?'FETCH_FAILED':'OTHER';console.error('ECHO chat failure',stage,name,code,reason);return fail(name==='TimeoutError'||name==='AbortError'?'AI 응답 시간이 초과됐어. 다른 모델로 다시 시도해 줘.':stage+' 중 오류 ('+name+(code?' / '+code:'')+' / '+reason+').',502)}
}
