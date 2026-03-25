import axios from 'axios';
import { PrismaClient, AIVerdict } from '@prisma/client';

const prisma = new PrismaClient();


interface Label {
  label: string,
  score: number
}

function formatLabels(labels: Label[]): string {
  return labels.map(item =>
    `"${item.label}" (${Math.round(item.score * 100)}%)`
  ).join();
}

async function predictToxicity(content: string): Promise<Label[]> {
  const res = await axios.post(
    'https://router.huggingface.co/hf-inference/models/unitary/toxic-bert',
    {
      inputs: content
    },
    {
      headers: {
        'Authorization': `Bearer ${process.env.HUGGING_FACE_API_KEY}`
      }
    }
  );
  // console.log('DEBUGGING: request to /unitary/toxic-bert for translation');
  // console.log(JSON.stringify(res.data));

  const ret: Label[] = [];
  const data = res.data;
  if (!Array.isArray(data) || !Array.isArray(data[0]))
    return ret;

  for (var item of data[0]) {
    const { label, score } = item;
    if (typeof label !== 'string' || typeof score !== 'number')
      continue;
    if (label === 'insult')
      continue;
    ret.push({ label, score });
  }
  return ret;
}

export async function postVerdict(  postId: number
): Promise<{
  aiVerdict: AIVerdict
  aiScore: number
  aiExplanation: string
} | {
  aiVerdict: null
  aiScore: null
  aiExplanation: string
}> {
  // find content of the post
  const currentPost = await prisma.postVersion.findFirst({
    where: { postId },
    orderBy: { createdAt: 'desc' },
    take: 1,
  });
  if (!currentPost) {
    return {
      aiVerdict: null,
      aiScore: null,
      aiExplanation: 'Error: failed to find post content.',
    };
  }

  const labels = await predictToxicity(currentPost.content);
  if (labels.length == 0) {
    return {
      aiVerdict: null,
      aiScore: null,
      aiExplanation: 'Error: prediction API returned no labels.',
    };
  }

  const aiScore = Math.max(...labels.map(item => item.score));
  if (aiScore >= 0.9) {
    const flaggedLabels = labels.filter(item => item.score >= 0.9);
    return {
      aiVerdict: AIVerdict.FLAGGED,
      aiScore,
      aiExplanation: `Flagged as ${formatLabels(flaggedLabels)}.`,
    };
  } else if (aiScore >= 0.7) {
    const flaggedLabels = labels.filter(item => item.score >= 0.7);
    return {
      aiVerdict: AIVerdict.REVIEW,
      aiScore,
      aiExplanation: `Content may be ${formatLabels(flaggedLabels)}.`,
    };
  } else {
    return {
      aiVerdict: AIVerdict.SAFE,
      aiScore,
      aiExplanation: 'No harmful content was identified.',
    };
  }

}

export async function threadVerdict(  threadId: number
): Promise<{
  aiVerdict: AIVerdict
  aiScore: number
  aiExplanation: string
} | {
  aiVerdict: null
  aiScore: null
  aiExplanation: string
}> {
  // find thread title
  const thread = await prisma.thread.findUnique({ where: {id: threadId} });
  if (!thread) {
    return {
      aiVerdict: null,
      aiScore: null,
      aiExplanation: 'Error: failed to find thread.',
    };
  }

  const labels = await predictToxicity(thread.title);
  if (labels.length == 0) {
    return {
      aiVerdict: null,
      aiScore: null,
      aiExplanation: 'Error: prediction API returned no labels.',
    };
  }

  const aiScore = Math.max(...labels.map(item => item.score));
  if (aiScore >= 90) {
    const flaggedLabels = labels.filter(item => item.score >= 90);
    return {
      aiVerdict: AIVerdict.FLAGGED,
      aiScore,
      aiExplanation: `Title flagged as ${formatLabels(flaggedLabels)}.`,
    }
  } else if (aiScore >= 50) {
    const flaggedLabels = labels.filter(item => item.score >= 50);
    return {
      aiVerdict: AIVerdict.REVIEW,
      aiScore,
      aiExplanation: `Title may be ${formatLabels(flaggedLabels)}.`,
    }
  } else {
    return {
      aiVerdict: AIVerdict.SAFE,
      aiScore,
      aiExplanation: 'No harmful content was identified.',
    }
  }

}
