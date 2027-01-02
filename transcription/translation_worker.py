"""IndicTrans2 English-to-Indic translation subprocess entry point."""

import json
import os
import sys

import torch
from IndicTransToolkit.processor import IndicProcessor
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer


SOURCE_LANGUAGE = 'eng_Latn'


def main():
    input_path, output_path = sys.argv[1:3]

    with open(input_path, 'r', encoding='utf-8') as input_file:
        payload = json.load(input_file)

    target_language = payload['target_language']
    segments = payload['segments']
    texts = [segment['text'] for segment in segments]

    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    dtype = torch.float16 if device == 'cuda' else torch.float32
    model_name = os.environ.get(
        'TRANSLATION_MODEL',
        'ai4bharat/indictrans2-en-indic-1B'
    )

    tokenizer = AutoTokenizer.from_pretrained(
        model_name,
        trust_remote_code=True
    )
    model = AutoModelForSeq2SeqLM.from_pretrained(
        model_name,
        trust_remote_code=True,
        dtype=dtype
    ).to(device)
    processor = IndicProcessor(inference=True)

    translations = []
    for text in texts:
        batch = processor.preprocess_batch(
            [text],
            src_lang=SOURCE_LANGUAGE,
            tgt_lang=target_language
        )
        inputs = tokenizer(
            batch,
            truncation=True,
            padding='longest',
            return_tensors='pt',
            return_attention_mask=True
        ).to(device)

        with torch.no_grad():
            generated_tokens = model.generate(
                **inputs,
                use_cache=False,
                min_length=0,
                max_length=256,
                num_beams=5,
                num_return_sequences=1
            )

        decoded = tokenizer.batch_decode(
            generated_tokens,
            skip_special_tokens=True,
            clean_up_tokenization_spaces=True
        )
        translations.extend(processor.postprocess_batch(
            decoded,
            lang=target_language
        ))

        if device == 'cuda':
            torch.cuda.empty_cache()

    translated_segments = []
    for segment, translated_text in zip(segments, translations):
        translated_segments.append({
            'speaker': segment['speaker'],
            'start': segment['start'],
            'end': segment['end'],
            'text': translated_text,
            'words': segment.get('words', [])
        })

    with open(output_path, 'w', encoding='utf-8') as output_file:
        json.dump(translated_segments, output_file, ensure_ascii=False)


if __name__ == '__main__':
    main()
