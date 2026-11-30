import {NextResponse} from 'next/server';
import {timingSafeEqual} from 'node:crypto';
export const runtime='nodejs';
export const maxDuration=60;
const models:Record<string,string>={'Gemini Flash':'google/gemini-3.5-flash',Gemini:'google/gemini-3.1-pro-preview',Claude:'anthropic/claude-sonnet-5.5','Claude Opus':'anthropic/claude-opus-5',GPT:'openai/gpt-5.6-sol'};
function fail(error:string,status:number){return NextResponse.json({error},{status})}
export async function POST(req:Request){
 const secret=process.env.ECHO_TEST_PASSWORD;
 if(!secret)return fail('관리자가 테스트 비밀번호를 설정해야 해.',503);
 const supplied=Buffer.from(req.headers.get('x-echo-test-password')||'');const expected=Buffer.from(secret);
 if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return fail('테스트 비밀번호가 올바르지 않아.',401);
 const token=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN;
 if(!token)return fail('AI Gateway 인증이 필요해.',503);
 try {
 const raw=await req.text();if(raw.length>300000)return fail('요청이 너무 길어.',413);
 const body=JSON.parse(raw);const model=Object.hasOwn(models,body.model)?models[body.model]:null;
 if(!model||typeof body.context!=='string'||!Array.isArray(body.messages))return fail('잘못된 채팅 요청이야.',400);
 const messages=body.messages.slice(-40).filter((m:unknown):m is {me:boolean;text:string}=>typeof m==='object'&&m!==null&&typeof (m as {me:unknown}).me==='boolean'&&typeof (m as {text:unknown}).text==='string').map((m:{me:boolean;text:string})=>({role:m.me?'user':'assistant',content:m.text.slice(0,12000)}));
 const result=await fetch('https://ai-gateway.vercel.sh/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'너는 캐릭터 롤플레이 진행자다. 설정에 맞는 NPC만 연기하고 PC의 행동이나 대사를 대신 결정하지 않는다. 여러 등장인물은 상황에 맞게 자연스럽게 등장시킨다. 아래 설정과 기억을 참고한다.\n'+body.context.slice(0,160000)},...messages],max_tokens:1800}),signal:AbortSignal.timeout(50000)});
 if(!result.ok)return fail('AI 응답 실패 ('+result.status+'). 인증, 크레딧, 예산 또는 모델 상태를 확인해 줘.',result.status===429?429:502);
 const data=await result.json();const reply=data.choices?.[0]?.message?.content;
 if(typeof reply!=='string'||!reply.trim())return fail('AI가 빈 답변을 반환했어.',502);
 return NextResponse.json({text:reply,model});
 }catch{return fail('AI 요청 처리 중 오류가 발생했어.',502)}
}
