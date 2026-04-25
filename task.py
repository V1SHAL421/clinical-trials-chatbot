"""
Format (60 minutes)

- Architecture Discussion (15 min) — We discuss your approach to the problem
- Live Coding (35 min) — You build the solution with screen sharing
- Review & Discussion (10 min) — We demo, review, and discuss production considerations

The task

Build a chatbot that answers natural language questions about clinical trials, backed by the ClinicalTrials.gov API.

For example, a user might ask "What phase 3 trials are recruiting for obesity?" and your chatbot should retrieve and present real trial data.

Think of this as a v1 of the product — it should work end-to-end, but also be designed with extensibility in mind. In a real setting, we'd be adding more tools, data sources, and more complex workflows over time. Keep that in mind as you think about architecture.

You'll discuss your approach first, then build it live. Use whatever frontend framework, language, and AI coding tools you'd normally use. We'll be using the ClinicalTrials.gov API v2 as the data source — details below.


What you'll need

- An LLM API key (OpenAI or Anthropic). If you don't have one, let me know and I'll provide a key for the interview.
- Your normal dev environment and AI coding tools — use whatever you'd normally use to build software (Cursor, Copilot, Claude Code, etc.).
- Screen sharing set up and ready to go.

ClinicalTrials.gov API v2

Familiarize yourself with the API before the interview. You don't need to memorize it, but understanding the data structure will help.

API docs: https://clinicaltrials.gov/data-api/api

Try this in your browser to see the response shape:
https://clinicaltrials.gov/api/v2/studies?query.cond=obesity&filter.overallStatus=RECRUITING&pageSize=3

Single trial lookup:
https://clinicaltrials.gov/api/v2/studies/NCT06973720

Take a look at the JSON response — note the nested structure and the fields available (title, status, sponsor, conditions, phases, outcomes, etc.). FYI: there is a yaml spec of the full API online that may be useful. 

What we're looking for

We want to see how you approach building an AI-powered product end-to-end: how you think about architecture, how you work with AI tools, and how you make decisions under time constraints. 

Please exercise as much technical flair as you can fit into the time.

Building for a wide range of people such as life science consultants doing research.
Mostly informational for v1. Maybe in v2 would want to export table as CSV of results.

1. Clarify query with user
2. Extract relevant parameters (condition, phase, status, etc.)
3. Call ClinicalTrials.gov API with those parameters
4. Process and format the API response
5. Present the results to the user

LLM Architecture:
- Role prompting, explain target audience and use case (make sure the scope is narrow)
- Clarifying questions to extract parameters (condition, phase, status, etc.)

1. "What trials are currently recruiting for obesity?"
2. "Tell me more about [NCT ID from result] — who is the sponsor and what's the primary endpoint?"
3. "Are there any trials comparing semaglutide to placebo for obesity?"
"""