"""
Chatbot Performance Analytics Script
------------------------------------
Reads interaction logs from the MongoDB `chat_logs` collection using PyMongo
and Pandas, computes key RAG performance KPIs, and upserts the summary into
the `metrics_summary` collection.

Includes a realistic synthetic log seeder so the portfolio dashboard displays
meaningful analytics immediately on first run if `chat_logs` is empty (or when
invoked with `--seed-synthetic`).
"""

from __future__ import annotations

import argparse
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import certifi
import pandas as pd
from dotenv import load_dotenv
from pymongo import MongoClient


def load_environment() -> None:
    """Load environment variables from analytics/.env or repository root .env."""
    script_dir = Path(__file__).resolve().parent
    for env_path in (script_dir / ".env", script_dir.parent / ".env"):
        if env_path.exists():
            load_dotenv(dotenv_path=env_path)


def build_synthetic_logs() -> list[dict[str, Any]]:
    """
    Generate realistic synthetic RAG chat logs strictly reflecting Meghanadh's
    portfolio domain and realistic fallback cases.
    """
    now = datetime.now(timezone.utc)
    samples = [
        (
            "What is Meghanadh's tech stack?",
            "Meghanadh works with Python, SQL (SQLite, Google BigQuery), JavaScript (Node.js), Pandas, NumPy, Matplotlib, NLTK, MongoDB, Django REST, Flask APIs, Docker, Git, and Vercel.",
            0.8942,
            512,
            False,
            "tech_stack",
        ),
        (
            "Tell me about his Apollo 24|7 internship",
            "At Apollo 24|7 (Oct 2026 - Present), Meghanadh is a Chatbot Intern building Node.js and MongoDB log pipelines, RAG workflows with vector embeddings and cosine similarity, and Python evaluation scripts.",
            0.9125,
            640,
            False,
            "experience",
        ),
        (
            "Explain his Article Recommender project",
            "He engineered an NLP recommendation pipeline using Python, Pandas, NLTK (TF-IDF and cosine similarity), and React across 5,000+ Kaggle articles, lifting simulated user engagement by 15%.",
            0.8814,
            585,
            False,
            "projects",
        ),
        (
            "What did he build for Student Walkthrough Tracking?",
            "He built a Student Walkthrough Tracking Application using Python, Django, SQLite/SQL, Flutter, and Vercel with normalized schemas and automated SQL reporting across 283 students.",
            0.8630,
            548,
            False,
            "projects",
        ),
        (
            "Does he have experience with MongoDB and Node.js?",
            "Yes. During his Chatbot Intern role at Apollo 24|7, he develops Node.js and MongoDB data pipelines to ingest, structure, and query conversational logs and intent data.",
            0.8475,
            490,
            False,
            "tech_stack",
        ),
        (
            "What is his CGPA and college?",
            "Meghanadh is pursuing a B.Tech in Data Science at Guntur Engineering College (2022 - 2026) with a CGPA of 8.10 / 10.0.",
            0.8750,
            420,
            False,
            "education_certifications",
        ),
        (
            "List his certifications",
            "His certifications include Python with Data Science (NPTEL, Jan 2025), Data Science using Python (Dexterity, Jun 2023), Digital Summit '25 (Miracle Soft, Dec 2025), and Cyber Security (BlackBucks, Jun 2024).",
            0.8590,
            475,
            False,
            "education_certifications",
        ),
        (
            "How can I contact Meghanadh?",
            "You can reach Meghanadh Bodapati at +91 9392424163 or bodapatimeghanadh1357@gmail.com, or connect via LinkedIn and GitHub.",
            0.8340,
            395,
            False,
            "contact_info",
        ),
        (
            "Tell me about the Event Attendance Management App",
            "He constructed Flask backend APIs integrated with structured SQLite/SQL tables, Flutter, and Vercel for fast query execution and automated digital attendance logging.",
            0.8690,
            560,
            False,
            "projects",
        ),
        (
            "What NLP or RAG techniques has he used?",
            "He has implemented Retrieval-Augmented Generation (RAG) with vector embeddings and cosine similarity at Apollo 24|7, as well as TF-IDF and NLTK text vectorization in his Article Recommender System.",
            0.8410,
            690,
            False,
            "tech_stack",
        ),
        (
            "Summarize Meghanadh's profile",
            "He is a 2026 Data Science graduate specializing in Python data pipelines, SQL analytics, normalized relational schemas, and LLM/NLP recommendation and chatbot analytics workflows.",
            0.8220,
            440,
            False,
            "profile_summary",
        ),
        (
            "Has he worked with Google BigQuery or A/B Testing?",
            "Yes, Google BigQuery (SQL) and A/B Testing / Statistical Analysis are listed in his technical skills.",
            0.7890,
            465,
            False,
            "tech_stack",
        ),
        (
            "What tools does he use for chatbot evaluation?",
            "He designs Python evaluation scripts using Pandas and PyMongo to track chatbot latency, intent distribution, and fallback patterns from MongoDB collections.",
            0.8540,
            610,
            False,
            "experience",
        ),
        (
            "What is his expected salary in USD?",
            "I don't have that specific detail in Meghanadh's profile, please contact him directly.",
            0.2640,
            340,
            True,
            "out_of_scope",
        ),
        (
            "Can he relocate to London next month?",
            "I don't have that specific detail in Meghanadh's profile, please contact him directly.",
            0.2315,
            325,
            True,
            "out_of_scope",
        ),
        (
            "Which SQL databases has he used in projects?",
            "He has worked with SQLite and SQL in his Django and Flask projects, as well as Google BigQuery.",
            0.8120,
            505,
            False,
            "tech_stack",
        ),
        (
            "What metrics improved in his Article Recommender?",
            "It increased simulated user engagement by 15% across 5,000+ Kaggle articles.",
            0.8780,
            480,
            False,
            "projects",
        ),
        (
            "What is his favorite programming book?",
            "I don't have that specific detail in Meghanadh's profile, please contact him directly.",
            0.2180,
            1045,
            True,
            "out_of_scope",
        ),
    ]

    docs: list[dict[str, Any]] = []
    for idx, (query, response, sim, latency, is_fb, intent) in enumerate(samples):
        docs.append(
            {
                "user_query": query,
                "bot_response": response,
                "top_similarity_score": sim,
                "latency_ms": latency,
                "is_fallback": is_fb,
                "detected_intent": intent,
                "timestamp": now - timedelta(minutes=(len(samples) - idx) * 15),
            }
        )
    return docs


def compute_metrics(logs: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute required RAG chatbot performance metrics using Pandas."""
    df = pd.DataFrame(logs)

    # Ensure expected columns exist and have clean numeric/boolean types
    df["latency_ms"] = pd.to_numeric(df["latency_ms"], errors="coerce").fillna(0.0)
    df["top_similarity_score"] = pd.to_numeric(
        df["top_similarity_score"], errors="coerce"
    ).fillna(0.0)
    df["is_fallback"] = df["is_fallback"].fillna(False).astype(bool)
    df["detected_intent"] = (
        df["detected_intent"].fillna("unknown").astype(str)
    )

    total_queries = int(len(df))
    avg_latency_ms = round(float(df["latency_ms"].mean()), 2)
    p95_latency_ms = round(float(df["latency_ms"].quantile(0.95)), 2)
    min_latency_ms = round(float(df["latency_ms"].min()), 2)
    max_latency_ms = round(float(df["latency_ms"].max()), 2)

    fallback_count = int(df["is_fallback"].sum())
    grounded_count = total_queries - fallback_count
    fallback_rate_pct = round(float((fallback_count / total_queries) * 100.0), 2)

    avg_similarity_score = round(float(df["top_similarity_score"].mean()), 4)

    intent_counts = df["detected_intent"].value_counts()
    top_intents = [
        {
            "intent": str(intent),
            "count": int(count),
            "percentage": round(float((count / total_queries) * 100.0), 1),
        }
        for intent, count in intent_counts.items()
    ]

    return {
        "summary_id": "latest",
        "total_queries": total_queries,
        "grounded_count": grounded_count,
        "fallback_count": fallback_count,
        "avg_latency_ms": avg_latency_ms,
        "p95_latency_ms": p95_latency_ms,
        "min_latency_ms": min_latency_ms,
        "max_latency_ms": max_latency_ms,
        "fallback_rate_pct": fallback_rate_pct,
        "avg_similarity_score": avg_similarity_score,
        "top_intents": top_intents,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Analyze RAG chatbot logs in MongoDB and upsert metrics_summary."
    )
    parser.add_argument(
        "--seed-synthetic",
        action="store_true",
        help="Insert synthetic sample chat logs even if chat_logs already contains data.",
    )
    args = parser.parse_args()

    load_environment()
    mongodb_uri = os.getenv(
        "MONGODB_URI", "mongodb://localhost:27018/meghanadh_portfolio"
    )
    db_name = os.getenv("MONGODB_DB_NAME", "meghanadh_portfolio")

    client_kwargs: dict[str, Any] = {"serverSelectionTimeoutMS": 5000}
    if mongodb_uri.startswith("mongodb+srv://") or "tls=true" in mongodb_uri.lower():
        client_kwargs["tlsCAFile"] = certifi.where()

    client = MongoClient(mongodb_uri, **client_kwargs)
    try:
        db = client[db_name]
        chat_logs_col = db["chat_logs"]
        metrics_col = db["metrics_summary"]

        existing_count = chat_logs_col.count_documents({})
        if existing_count == 0 or args.seed_synthetic:
            synthetic_docs = build_synthetic_logs()
            chat_logs_col.insert_many(synthetic_docs)
            print(
                f"Inserted {len(synthetic_docs)} synthetic sample logs into `chat_logs`."
            )

        logs = list(chat_logs_col.find({}, {"_id": 0}))
        if not logs:
            print("No chat logs available to analyze.")
            return

        summary = compute_metrics(logs)

        metrics_col.update_one(
            {"summary_id": "latest"},
            {"$set": summary},
            upsert=True,
        )

        print("\n=== Chatbot Performance Analytics Summary ===")
        print(f"Total Queries Evaluated : {summary['total_queries']}")
        print(f"Average Latency (ms)    : {summary['avg_latency_ms']}")
        print(f"P95 Latency (ms)        : {summary['p95_latency_ms']}")
        print(f"Fallback Rate (%)       : {summary['fallback_rate_pct']}%")
        print(f"Avg Cosine Similarity   : {summary['avg_similarity_score']}")
        print("Top Asked Intents:")
        for item in summary["top_intents"]:
            print(
                f"  - {item['intent']}: {item['count']} ({item['percentage']}%)"
            )
        print(f"\nUpserted summary into `{db_name}.metrics_summary` (summary_id='latest').")
    finally:
        client.close()


if __name__ == "__main__":
    main()
