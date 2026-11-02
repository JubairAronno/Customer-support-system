from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
from openai import OpenAI
import os
import json

# Load environment variables
load_dotenv()

# OpenRouter Client
client = OpenAI(
    api_key=os.getenv("OPENROUTER_API_KEY"),
    base_url="https://openrouter.ai/api/v1",
)

app = Flask(__name__)
with open("knowledge_base/faq.json", "r", encoding="utf-8") as f:
    knowledge_base = json.load(f)


@app.route("/")
def home():
    return render_template("index.html")


def search_knowledge_base(user_message):
    user_message = user_message.lower()

    best_answer = None
    highest_score = 0

    for item in knowledge_base:
        score = 0

        # Check keywords
        for keyword in item["keywords"]:
            if keyword.lower() in user_message:
                score += 1

        # Check question text
        if item["question"].lower() in user_message:
            score += 3

        if score > highest_score:
            highest_score = score
            best_answer = item["answer"]

    return best_answer


@app.route("/chat", methods=["POST"])
def chat():

    data = request.get_json()
    user_message = data.get("message")

    kb_answer = search_knowledge_base(user_message)

    print("Knowledge Base Answer:", kb_answer)

    ticket_summary = ""

    try:

        # ==========================
        # AI Customer Support Reply
        # ==========================
        completion = client.chat.completions.create(
            model="openai/gpt-oss-20b:free",
            messages=[
                {
                    "role": "system",
                    "content": f"""
You are an AI Customer Support Assistant.

If relevant company information is provided below, use it as the primary source.

Company Knowledge:

{kb_answer if kb_answer else "No relevant information found."}

Rules:
- Prefer the company knowledge over general knowledge.
- If the knowledge base contains the answer, do not invent another one.
- Reply professionally.
- Keep answers under 120 words.
- Be polite and concise.
- Ask follow-up questions when needed.
- Help customers with refunds, payments, deliveries, technical issues and product information.
"""
                },
               
                {
                    "role": "user",
                    "content": user_message
                }
            ]
        )

        reply = completion.choices[0].message.content.strip()

        # ==========================
        # Automatic Ticket Summarization
        # ==========================

        summary_completion = client.chat.completions.create(
            model="openai/gpt-oss-20b:free",
            messages=[
                {
                    "role": "system",
                    "content": """
You are a customer support ticket summarizer.

Generate EXACTLY THREE bullet points.

Rules:
- First bullet: Customer issue.
- Second bullet: Support action taken.
- Third bullet: Resolution or next step.
- Keep each bullet under 20 words.
- Return ONLY the bullet points.
"""
                },
                {
                    "role": "user",
                    "content": f"""
Customer Message:
{user_message}

Assistant Reply:
{reply}
"""
                }
            ]
        )

        ticket_summary = summary_completion.choices[0].message.content.strip()

        # ==========================
        # Sentiment Analysis
        # ==========================

        sentiment_completion = client.chat.completions.create(
            model="openai/gpt-oss-20b:free",
            messages=[
                {
                    "role": "system",
                    "content": """
You are a customer sentiment classifier.

Classify the user's message into exactly ONE sentiment.

Possible sentiments:
- Positive
- Neutral
- Negative

Return ONLY valid JSON.

Example:

{
    "sentiment":"Negative",
    "confidence":98
}

Rules:
- Confidence must be between 0 and 100.
- Return JSON only.
- No explanation.
"""
                },
                {
                    "role": "user",
                    "content": user_message
                }
            ]
        )

        sentiment_response = sentiment_completion.choices[0].message.content.strip()

        try:
            sentiment_data = json.loads(sentiment_response)

            sentiment = sentiment_data.get("sentiment", "Unknown")
            sentiment_confidence = sentiment_data.get("confidence", 0)

        except Exception:
            sentiment = "Unknown"
            sentiment_confidence = 0

        # ==========================
        # Advanced Intent Detection
        # ==========================
        intent_completion = client.chat.completions.create(
            model="openai/gpt-oss-20b:free",
            messages=[
                {
                    "role": "system",
                    "content": """
You are an AI Customer Support Intent Classifier.

Classify the customer's message into EXACTLY ONE intent.

Available intents:

Refund Request
Refund Status
Return Request
Exchange Request
Order Cancellation
Order Status
Order Tracking
Late Delivery
Missing Package
Wrong Product
Damaged Product
Missing Item
Shipping Address Change
Shipping Cost Inquiry
Payment Failed
Double Payment
Invoice Request
Billing Issue
Subscription Purchase
Subscription Cancellation
Subscription Renewal
Password Reset
Login Issue
Account Locked
Update Account Information
Delete Account
Technical Support
Website Bug
Mobile App Bug
Product Installation
Warranty Claim
Replacement Request
Product Information
Product Availability
Feature Request
Product Recommendation
Discount Inquiry
Coupon Issue
Store Location
Business Hours
Complaint
Feedback
Thank You
Greeting
Goodbye
Human Agent Request
General Inquiry
Security Concern
Privacy Concern
Spam Report
Other

Return ONLY valid JSON.

Example:

{
    "intent":"Late Delivery",
    "confidence":96
}

Rules:
- Confidence must be between 0 and 100.
- Return JSON only.
- No explanation.
- No markdown.
"""
                },
                {
                    "role": "user",
                    "content": user_message
                }
            ]
        )

        intent_response = intent_completion.choices[0].message.content.strip()

        try:
            intent_data = json.loads(intent_response)
            intent = intent_data.get("intent", "Unknown")
            confidence = intent_data.get("confidence", 0)

        except Exception:
            intent = "Unknown"
            confidence = 0

    except Exception as e:

        print(e)

        reply = "Sorry, I couldn't contact OpenRouter."
        ticket_summary = "Summary unavailable."
        intent = "Unknown"
        confidence = 0
        sentiment = "Unknown"
        sentiment_confidence = 0

    return jsonify({
        "reply": reply,
        "ticket_summary": ticket_summary,
        "intent": intent,
        "confidence": confidence,
        "sentiment": sentiment,
        "sentiment_confidence": sentiment_confidence
    })


if __name__ == "__main__":
    app.run(debug=True)