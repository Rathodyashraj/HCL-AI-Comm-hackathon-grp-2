// npm run ai:retrieval-check
// Runs the AI-B evidence questions through the real retrieval (local embeddings + the filtered
// pgvector query) for the right demo user, and prints the top excerpts with their scores.
// Used to tune the thresholds in config/business.js. Does not call Gemini.
import { business } from '../src/config/business.js';
import { prismaAdmin, disconnectAll } from '../src/db/prisma.js';
import { withOrg } from '../src/db/withOrg.js';
import { embedQuery } from '../src/ai/embeddings.js';
import { audiencesFor, retrieve } from '../src/modules/knowledge/retriever.js';
import { today } from '../src/utils/dates.js';

const QUESTIONS = [
  ['rohan.mehta@meridian-ind.example', 'Who needs to approve an order of INR 15 lakh?'],
  ['rohan.mehta@meridian-ind.example', 'Who needs to approve an order above INR 25 lakh?'],
  ['rohan.mehta@meridian-ind.example', 'What are our payment terms?'],
  ['anand.kulkarni@zenith-tex.example', 'What are our payment terms?'],
  ['rohan.mehta@meridian-ind.example', 'What warranty does the VL-14 laptop have?'],
  ['rohan.mehta@meridian-ind.example', 'How long do I have to report damaged goods?'],
  ['neeraj.bhat@meridian-ind.example', 'What happens if an invoice price is above the PO price?'],
  ['rohan.mehta@meridian-ind.example', 'Do you accept a letter of credit?'],
  ['rohan.mehta@meridian-ind.example', 'What is the company policy on parental leave?'],
];

const { minScore, highScore, topK } = business.ai.retrieval;
console.log(
  `Thresholds: high ${highScore}, min ${minScore}; top-k ${topK}; as of ${today().toISOString().slice(0, 10)}\n`,
);

for (const [email, question] of QUESTIONS) {
  const user = await prismaAdmin.user.findUniqueOrThrow({ where: { email } });
  const queryVector = await embedQuery(question);
  const rows = await withOrg(user.organizationId, (tx) =>
    retrieve(tx, {
      organizationId: user.organizationId,
      audiences: audiencesFor(user.roles),
      asOf: today(),
      queryVector,
      topK,
    }),
  );
  const top = rows[0]?.score ?? 0;
  const verdict =
    top >= highScore ? 'HIGH-capable' : top >= minScore ? 'answer (MEDIUM)' : 'NOT FOUND';
  console.log(`${user.name.split(' ')[0]}: ${question}  ->  top ${top.toFixed(3)} (${verdict})`);
  for (const r of rows)
    console.log(`   ${r.score.toFixed(3)}  ${r.title} > ${r.section} (v${r.version})`);
  console.log();
}
await disconnectAll();
