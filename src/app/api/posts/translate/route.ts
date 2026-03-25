import { NextResponse } from 'next/server';
import axios from 'axios';


async function translate(text: string): Promise<string | null> {
  const res = await axios.post(
    'https://router.huggingface.co/hf-inference/models/Helsinki-NLP/opus-mt-mul-en',
    {
      inputs: text
    },
    {
      headers: {
        'Authorization': `Bearer ${process.env.HUGGING_FACE_API_KEY}`
      }
    }
  );
  const data = res.data;
  console.log(': request for translation');
  console.log(JSON.stringify(data));
  if (!Array.isArray(data) || data.length === 0)
    return null;

  const { translation_text } = data[0];
  if (typeof translation_text !== 'string')
    return null;
  return translation_text;
}

/**
 * request body needs `text` field
 */
export async function POST(req: Request) {
  const body = await req.json();
  const text = body.text;
  if (!text)
    return NextResponse.json({ error: 'No text to translate' }, { status: 400 });

  try {
    const translationText = await translate(text);
    if (!translationText)
      return NextResponse.json({ error: 'Translation failed' }, { status: 404 });
    return NextResponse.json({ text: translationText }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error }, { status: 500 });
  }
}
