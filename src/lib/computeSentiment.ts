import { Thread } from "@prisma/client";


export function computeSentiment(thread: Thread): {
  homeSentiment: number | null,
  awaySentiment: number | null,
  totalSentiment: number | null,
} {
  let homeSentiment: number | null = null;
  let awaySentiment: number | null = null;
  let totalSentiment: number | null = null;

  // compute home sentiment
  if (
    thread.homeSentiment !== null
    && thread.homePosts !== null
    && thread.homePosts > 0
  ) {
    homeSentiment = thread.homeSentiment / thread.homePosts;
  }

  // compute away sentiment
  if (
    thread.awaySentiment !== null
    && thread.awayPosts !== null
    && thread.awayPosts > 0
  ) {
    awaySentiment = thread.awaySentiment / thread.awayPosts;
  }

  // compute total sentiment
  if (
    thread.homePosts !== null
    && thread.awayPosts !== null
    && thread.homeSentiment !== null
    && thread.awaySentiment !== null
    && thread.homePosts + thread.awayPosts > 0
  ) {
    totalSentiment = (thread.homeSentiment + thread.awaySentiment) / (thread.homePosts + thread.awayPosts);
  }

  return {
    homeSentiment,
    awaySentiment,
    totalSentiment,
  };
}
