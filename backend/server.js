import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import {
  classifyIntent,
  cosineSimilarity,
  generateEmbedding,
  getDb,
  getGenAIClient,
  loadEnv,
} from './rag_utils.js';

loadEnv();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '..', 'frontend');

const FALLBACK_MESSAGE =
  "I don't have that specific detail in Meghanadh's profile, please contact him directly.";

const SYSTEM_PROMPT =
  "Answer only using the provided resume context for Meghanadh Bodapati. If the answer is not in the context, respond with: 'I don't have that specific detail in Meghanadh's profile, please contact him directly.' and flag this response as a fallback.";

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(FRONTEND_DIR));

/**
 * Health check endpoint reporting MongoDB readiness and collection counts.
 */
app.get('/api/health', async (_req, res) => {
  try {
    const { db } = await getDb();
    await db.command({ ping: 1 });

    const [chunksCount, logsCount, latestMetrics] = await Promise.all([
      db.collection('resume_chunks').countDocuments(),
      db.collection('chat_logs').countDocuments(),
      db.collection('metrics_summary').findOne({}, { sort: { generated_at: -1 } }),
    ]);

    res.json({
      status: 'ok',
      database: 'connected',
      resume_chunks: chunksCount,
      chat_logs: logsCount,
      has_metrics_summary: Boolean(latestMetrics),
    });
  } catch (err) {
    res.status(500).json({
      status: 'error',
      message: err.message,
    });
  }
});

/**
 * RAG Chat endpoint:
 * 1. Measures start time.
 * 2. Embeds user question with text-embedding-004 and retrieves top 3 chunks via cosine similarity.
 * 3. Generates grounded reply via gemini-2.5-flash.
 * 4. Computes latency_ms and logs interaction to MongoDB chat_logs.
 */
app.post('/api/chat', async (req, res) => {
  const startTime = Date.now();
  const rawQuery = req.body?.query ?? req.body?.message ?? '';
  const userQuery = typeof rawQuery === 'string' ? rawQuery.trim() : '';

  if (!userQuery) {
    return res.status(400).json({
      error: 'Please provide a non-empty question in `query` or `message`.',
    });
  }

  try {
    const [{ db }, ai] = await Promise.all([
      getDb(),
      Promise.resolve().then(() => getGenAIClient()),
    ]);

    const chunks = await db.collection('resume_chunks').find({}).toArray();
    if (chunks.length === 0) {
      return res.status(503).json({
        error:
          'Knowledge base is empty. Run `npm run seed` inside /backend to seed resume_chunks.',
      });
    }

    // Step 1: Embed user query
    const queryEmbedding = await generateEmbedding(ai, userQuery);

    // Step 2: Score all resume chunks using cosine similarity and take top 3
    const rankedChunks = chunks
      .map((chunk) => ({
        chunk_id: chunk.chunk_id,
        section: chunk.section,
        title: chunk.title,
        content: chunk.content,
        score: cosineSimilarity(queryEmbedding, chunk.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const topSimilarityScore = Number(
      (rankedChunks[0]?.score ?? 0).toFixed(4)
    );

    const contextBlock = rankedChunks
      .map(
        (c, idx) =>
          `[Context ${idx + 1} | Section: ${c.title} | Similarity: ${c.score.toFixed(4)}]\n${c.content}`
      )
      .join('\n\n');

    // Step 3: Generate response grounded strictly on retrieved resume chunks
    const prompt = `Resume Context for Meghanadh Bodapati:\n${contextBlock}\n\nUser Question: ${userQuery}`;

    const generation = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.2,
      },
    });

    let botResponse = (generation?.text || '').trim();
    if (!botResponse) {
      botResponse = FALLBACK_MESSAGE;
    }

    const normalizedReply = botResponse.toLowerCase();
    const isFallback =
      normalizedReply.includes("don't have that specific detail") ||
      normalizedReply.includes('please contact him directly') ||
      topSimilarityScore < 0.25;

    // Strip any meta-annotation if the model echoed "flagged as a fallback"
    botResponse = botResponse
      .replace(/\s*[\[(]?flagged as (?:a )?fallback[\])]?\.?$/i, '')
      .trim();

    // Normalize fallback output if similarity threshold triggered fallback
    if (isFallback && !botResponse.toLowerCase().includes('please contact him directly')) {
      botResponse = FALLBACK_MESSAGE;
    }

    const latencyMs = Date.now() - startTime;
    const detectedIntent = classifyIntent(
      userQuery,
      rankedChunks[0]?.section,
      isFallback
    );

    // Step 4: Persist interaction telemetry to MongoDB `chat_logs`
    const logDocument = {
      user_query: userQuery,
      bot_response: botResponse,
      top_similarity_score: topSimilarityScore,
      latency_ms: latencyMs,
      is_fallback: isFallback,
      detected_intent: detectedIntent,
      timestamp: new Date(),
    };

    await db.collection('chat_logs').insertOne(logDocument);

    return res.json({
      response: botResponse,
      top_similarity_score: topSimilarityScore,
      latency_ms: latencyMs,
      is_fallback: isFallback,
      detected_intent: detectedIntent,
      sources: rankedChunks.map((c) => ({
        title: c.title,
        section: c.section,
        similarity: Number(c.score.toFixed(4)),
      })),
    });
  } catch (err) {
    const latencyMs = Date.now() - startTime;
    console.error('Error in POST /api/chat:', err);
    return res.status(500).json({
      error: 'Failed to process chat request.',
      details: err.message,
      latency_ms: latencyMs,
    });
  }
});

/**
 * Metrics endpoint serving the latest Python-computed document from `metrics_summary`.
 */
app.get('/api/metrics', async (_req, res) => {
  try {
    const { db } = await getDb();
    const summary = await db
      .collection('metrics_summary')
      .findOne({}, { sort: { generated_at: -1, _id: -1 } });

    if (!summary) {
      return res.json({
        empty: true,
        message:
          'No analytics summary found yet. Run `python analytics/analyze_metrics.py` to compute metrics.',
      });
    }

    return res.json({
      empty: false,
      ...summary,
    });
  } catch (err) {
    console.error('Error in GET /api/metrics:', err);
    return res.status(500).json({
      error: 'Failed to retrieve metrics summary.',
      details: err.message,
    });
  }
});

/**
 * Serve the portfolio single-page application for non-API routes.
 */
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return next();
  }
  return res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(
      `Meghanadh Portfolio & RAG Server listening on http://localhost:${PORT}`
    );
  });
}

export default app;
