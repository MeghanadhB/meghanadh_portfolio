import {
  closeDb,
  generateEmbedding,
  getDb,
  getGenAIClient,
  loadEnv,
} from './rag_utils.js';

loadEnv();

/**
 * Resume knowledge base chunks strictly grounded on Meghanadh Bodapati's resume.
 */
const RESUME_CHUNKS = [
  {
    chunk_id: 'profile_contact',
    section: 'contact_info',
    title: 'Profile & Contact Information',
    content: [
      'Name: Meghanadh Bodapati.',
      'Phone: +91 9392424163.',
      'Email: bodapatimeghanadh1357@gmail.com.',
      'LinkedIn: https://www.linkedin.com/in/meghanadh-bodapati-43b01224a.',
      'GitHub: https://github.com/MeghanadhB.',
    ].join(' '),
  },
  {
    chunk_id: 'professional_summary',
    section: 'profile_summary',
    title: 'Professional Summary',
    content:
      'Meghanadh Bodapati is a Data Science graduate (2026) specializing in Python data pipelines, SQL analytics, and LLM/NLP workflows. He is experienced in extracting insights from unstructured text, designing normalized relational schemas, and building end-to-end recommendation and chatbot analytics solutions.',
  },
  {
    chunk_id: 'technical_skills',
    section: 'tech_stack',
    title: 'Technical Skills & Tech Stack',
    content: [
      'Languages & Querying: Python, SQL (SQLite, Google BigQuery), JavaScript (Node.js).',
      'Data Science & ML: Pandas, NumPy, Matplotlib, NLTK, Statistical Analysis, A/B Testing, RAG / LLM Data Extraction.',
      'Databases & Backend: MongoDB, Relational Schema Design, Django REST, Flask APIs.',
      'Tools & Cloud: Git, GitHub, Docker, MS Excel (Pivot Tables, Data Cleaning), Vercel.',
    ].join(' '),
  },
  {
    chunk_id: 'experience_apollo247',
    section: 'experience',
    title: 'Experience — Apollo 24|7 (Chatbot Intern)',
    content: [
      'Role: Chatbot Intern at Apollo 24|7 (Oct 2026 – Present). Focus: Chatbot Systems & LLM/RAG Data Analysis.',
      'Tech Stack: Node.js, MongoDB, LLM / RAG, Vector Embeddings.',
      'Responsibilities & Impact:',
      '- Developing and engineering Node.js and MongoDB data pipelines to ingest, store, structure, and query conversational logs, user interactions, and user intent data.',
      '- Implementing Retrieval-Augmented Generation (RAG) and LLM-driven text extraction workflows using vector embeddings and cosine similarity to ground LLM responses in domain knowledge and evaluate retrieval relevance.',
      '- Designing Python (Pandas, PyMongo) evaluation scripts and automated chatbot analytics tools to track chatbot latency, aggregate intent metrics, surface fallback patterns, and generate structured diagnostic reports from MongoDB collections.',
    ].join(' '),
  },
  {
    chunk_id: 'project_article_recommender',
    section: 'projects',
    title: 'Key Project — Article Recommender System',
    content: [
      'Project: Article Recommender System.',
      'Tech Stack: Python, Pandas, NLTK, React.',
      'Details: Engineered an NLP recommendation pipeline using TF-IDF and cosine similarity (NLTK) across 5,000+ Kaggle articles to personalize user content feeds. Increased simulated user engagement by 15% by cleaning, tokenizing, and vectorizing unstructured text data in Python to deliver curated topic feeds.',
    ].join(' '),
  },
  {
    chunk_id: 'project_student_walkthrough',
    section: 'projects',
    title: 'Key Project — Student Walkthrough Tracking Application',
    content: [
      'Project: Student Walkthrough Tracking Application.',
      'Tech Stack: Python, Django, SQLite / SQL, Flutter, Vercel.',
      'Details: Designed normalized relational database schemas and automated SQL reporting queries to track real-time participation metrics across 283 students. Replaced manual tracking with automated Django REST analytics endpoints and cloud-hosted APIs on Vercel to streamline administrative reporting.',
    ].join(' '),
  },
  {
    chunk_id: 'project_event_attendance',
    section: 'projects',
    title: 'Key Project — Event Attendance Management App',
    content: [
      'Project: Event Attendance Management App.',
      'Tech Stack: Python, Flask, SQLite / SQL, Flutter, Vercel.',
      'Details: Constructed Flask backend APIs integrated with structured SQLite/SQL tables for fast query execution, digital attendance logging, and record retrieval. Automated log generation and real-time attendance verification workflows, eliminating manual paper records for administrative review.',
    ].join(' '),
  },
  {
    chunk_id: 'education_certifications',
    section: 'education_certifications',
    title: 'Education & Certifications',
    content: [
      'Education: B.Tech in Data Science at Guntur Engineering College (2022 – 2026), CGPA: 8.10 / 10.0.',
      'Certifications:',
      '- Python with Data Science – NPTEL (Jan 2025).',
      '- Data Science using Python – Dexterity (Jun 2023).',
      "- Digital Summit '25 – Miracle Soft (Dec 2025).",
      '- Cyber Security – BlackBucks (Jun 2024).',
    ].join(' '),
  },
];

async function seedKnowledgeBase() {
  console.log('Connecting to MongoDB and Gemini API...');
  const { db } = await getDb();
  const ai = getGenAIClient();
  const collection = db.collection('resume_chunks');

  console.log(
    `Generating embeddings for ${RESUME_CHUNKS.length} resume chunks using text-embedding-004...`
  );

  const now = new Date();
  const seededDocs = [];

  for (const chunk of RESUME_CHUNKS) {
    const embeddingText = `${chunk.title}\n${chunk.content}`;
    const embedding = await generateEmbedding(ai, embeddingText);

    seededDocs.push({
      ...chunk,
      embedding,
      embedding_model: 'text-embedding-004',
      embedding_dimensions: embedding.length,
      updated_at: now,
    });

    console.log(
      `  [OK] ${chunk.chunk_id} (${chunk.title}) -> ${embedding.length}-dim vector`
    );
  }

  // Replace existing resume_chunks cleanly so re-seeding is idempotent
  await collection.deleteMany({});
  await collection.insertMany(seededDocs);
  await collection.createIndex({ chunk_id: 1 }, { unique: true });

  console.log(
    `\nSuccessfully seeded ${seededDocs.length} chunks into MongoDB collection "resume_chunks".`
  );
}

seedKnowledgeBase()
  .catch((err) => {
    console.error('Failed to seed knowledge base:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
