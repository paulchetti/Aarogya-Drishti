"""Local extractive selection. Only built-in questions go to the model."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LINKS = json.loads((ROOT / 'shared/guideLinks.json').read_text(encoding='utf8'))
CARDS = json.loads((ROOT / 'aarogya-drishti-ai/oncology_dictionary.json').read_text(encoding='utf8'))
QUESTIONS = {card['id']: card['question']['en'] for card in CARDS['qa_knowledge_base']}


def select_line(topic, model, backend, processor):
    if not isinstance(topic, str) or topic not in LINKS:
        raise ValueError('Unknown guide topic')
    options = LINKS[topic]
    prompt = '\n'.join([
        'Pick the closest related follow-up question. Return only its number.',
        QUESTIONS[topic],
        *(f'{i}. {QUESTIONS[option]}' for i, option in enumerate(options, 1)),
        'Answer with just one digit: 1, 2 or 3.'
    ])
    if backend == 'LiteRT CPU':
        import litert_lm as lm
        with model.create_conversation(
            sampler_config=lm.SamplerConfig(top_k=1),
            extra_context={'enable_thinking': False}
        ) as conversation:
            answer = str(conversation.send_message(lm.Contents.of(prompt), max_output_tokens=40)).strip()
    else:
        import torch
        with torch.inference_mode():
            inputs = processor.apply_chat_template(
                [{'role':'user','content':[{'type':'text','text':prompt}]}],
                tokenize=True, return_dict=True, return_tensors='pt',
                add_generation_prompt=True, enable_thinking=False
            ).to(model.device)
            output = model.generate(**inputs, max_new_tokens=40, do_sample=False)
            answer = processor.decode(output[0, inputs['input_ids'].shape[-1]:], skip_special_tokens=True).strip()
    # Match only a unique option number or an exact approved question.
    digits = set(re.findall(r'(?<!\w)[1-3](?!\w)',answer))
    matches = {str(i+1) for i,key in enumerate(options) if QUESTIONS[key].casefold() in answer.casefold()}
    valid = matches | digits
    if len(valid)!=1:
        raise ValueError('Unusable selection')
    answer=valid.pop()
    if int(answer)>len(options):
        raise ValueError('Invalid selection')
    return int(answer)-1
