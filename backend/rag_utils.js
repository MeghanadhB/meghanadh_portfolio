import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Load environment variables from backend/.env first, then repository root .env.
 */
export function loadEnv() {
  const candidatePaths = [
    path.resolve(__dirname, '.env'),
    path.resolve(__dirname, '..', '.env'),
  ];

  for (const envPath of candidatePaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

loadEnv();

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://localhost:27018/meghanadh_portfolio';
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || 'meghanadh_portfolio';

let cachedClient = null;
let cachedDb = null;

/**
 * Connect to MongoDB using a cached client instance (safe for local & serverless).
 * @returns {Promise<{ client: MongoClient, db: import('mongodb').Db }>}
 */
export async function getDb() {
  if (cachedClient && cachedDb) {
    return { client: cachedClient, db: cachedDb };
  }

  const client = new MongoClient(MONGODB_URI, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
  });

  await client.connect();
  const db = client.db(MONGODB_DB_NAME);

  cachedClient = client;
  cachedDb = db;
  return { client, db };
}

/**
 * Close the cached MongoDB client (used by CLI scripts like seed_kb.js).
 */
export async function closeDb() {
  if (cachedClient) {
    await cachedClient.close();
    cachedClient = null;
    cachedDb = null;
  }
}

/**
 * Instantiate the official Google GenAI SDK client.
 * @returns {GoogleGenAI}
 */
export function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error(
      'GEMINI_API_KEY is missing or unset. Configure it in your .env file.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Generate a dense vector embedding using Gemini `text-embedding-004`.
 * @param {GoogleGenAI} ai
 * @param {string} text
 * @returns {Promise<number[]>}
 */
export async function generateEmbedding(ai, text) {
  const response = await ai.models.embedContent({
    model: 'gemini-embedding-001',
    contents: text,
  });

  const values =
    response?.embeddings?.[0]?.values ?? response?.embedding?.values;

  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Failed to extract embedding vector from Gemini response.');
  }

  return values;
}

/**
 * Compute cosine similarity between two equal-length numeric vectors.
 * Returns 0 when either vector has zero magnitude or dimensions mismatch.
 * @param {number[]} vecA
 * @param {number[]} vecB
 * @returns {number}
 */
export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) {
    return 0;
  }

  return dotProduct / denominator;
}

/**
 * Classify the user's query into a structured intent label for analytics.
 * @param {string} query
 * @param {string | undefined} topSection
 * @param {boolean} isFallback
 * @returns {string}
 */
export function classifyIntent(query, topSection, isFallback) {
  if (isFallback) {
    return 'out_of_scope';
  }

  const q = query.toLowerCase();

  if (
    /\b(skill|stack|tech|language|python|sql|mongodb|node|pandas|docker|vercel|framework|tool)\b/.test(
      q
    )
  ) {
    return 'tech_stack';
  }
  if (
    /\b(apollo|intern|internship|experience|work|job|role|chatbot)\b/.test(q)
  ) {
    return 'experience';
  }
  if (
    /\b(project|recommender|article|walkthrough|attendance|flask|django|kaggle|flutter)\b/.test(
      q
    )
  ) {
    return 'projects';
  }
  if (
    /\b(education|college|degree|cgpa|b\.?tech|guntur|certif|nptel|dexterity|miracle|blackbucks)\b/.test(
      q
    )
  ) {
    return 'education_certifications';
  }
  if (/\b(contact|email|phone|number|linkedin|github|reach|hire)\b/.test(q)) {
    return 'contact_info';
  }
  if (/\b(summary|about|who|profile|background|graduate)\b/.test(q)) {
    return 'profile_summary';
  }

  return topSection || 'general_resume';
}
