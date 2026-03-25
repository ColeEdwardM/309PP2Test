import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function test() {

  // Fetch threads with posts and their versions to verify the data
  const threads = await prisma.thread.findMany({
    include: {
      posts: {
        include: {
          versions: true,
        },
      },
    },
  });

  console.log(JSON.stringify(threads, null, 2));
}

test()
  .finally(async () => {
    await prisma.$disconnect();
  });