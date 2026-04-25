import os
from dotenv import load_dotenv

load_dotenv()

def test_llm_api_key_loaded():
    key = os.getenv("ANTHROPIC_API_KEY")
    assert key is not None, "ANTHROPIC_API_KEY not found in .env"
    assert len(key) > 0, "ANTHROPIC_API_KEY is empty"
    print(f"ANTHROPIC_API_KEY loaded: {key[:4]}...{key[-4:]}")

if __name__ == "__main__":
    test_llm_api_key_loaded()
    print("OK")
