import {topics} from './offlineGuide';

// Pass only the built-in topic and sentences. A model can select a line but
// cannot author the reply or edit the original context.
export function guideLines(answer) {
  const topic = topics.find(t => t.answer === answer || t.telugu === answer);
  if (!topic) return null;
  return {title:topic.answer === answer ? topic.en : topic.te, lines:answer.split(/(?<=\.)\s+/)};
}

export async function selectGuideLine(engine, answer, signal) {
  const guide = guideLines(answer);
  if (!guide) throw Error('Unsupported topic');
  const {title,lines} = guide;
  const conversation = await engine.createConversation({
    sessionConfig:{maxOutputTokens:8}, thinkingConfig:{enableThinking:false},
  });
  const cancel = () => conversation.cancel();
  try {
    signal.throwIfAborted();
    signal.addEventListener('abort',cancel,{once:true});
    const text = ['Select the most important sentence for this topic. Reply with its number only.',
      title, ...lines.map((line,i)=>String(i+1)+'. '+line)].join('\n');
    const result = await conversation.sendMessage({role:'user',content:[{type:'text',text}]});
    signal.throwIfAborted();
    const reply = (typeof result.content === 'string' ? result.content :
      result.content.filter(item=>item.type==='text').map(item=>item.text).join('')).trim();
    if (!/^[1-9]$/.test(reply) || !lines[Number(reply)-1]) throw Error('Output withheld');
    return lines[Number(reply)-1];
  } finally {
    signal.removeEventListener('abort',cancel);
    await conversation.close();
  }
}
