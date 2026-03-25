import { NextResponse } from 'next/server';
import axios from 'axios';


async function summarize(text: string): Promise<string | null> {
  const res = await axios.post(
    'https://router.huggingface.co/hf-inference/models/facebook/bart-large-cnn',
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
  // console.log('DEBUGGING: request for summary');
  // console.log(JSON.stringify(data));
  if (!Array.isArray(data) || data.length === 0)
    return null;

  const { summary_text } = data[0];
  if (typeof summary_text !== 'string')
    return null;
  return summary_text;
}

/**
 * request body needs `text` field
 */
export async function POST(req: Request) {
  const body = await req.json();
  const text = body.text;
  if (!text)
    return NextResponse.json({ error: 'No text to summarize' }, { status: 400 });

  try {
    const summaryText = await summarize(text);
    if (!summaryText)
      return NextResponse.json({ error: 'Summary failed' }, { status: 404 });
    return NextResponse.json({ text: summaryText }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error }, { status: 500 });
  }
}
