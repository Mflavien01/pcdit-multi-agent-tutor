import os
import json
from dotenv import load_dotenv
from crewai import LLM

load_dotenv()

#models and order of the providers come from the shared policy file
policy_path=os.path.join(os.path.dirname(__file__), "..", "..", "shared", "config", "llm-policy.json")
with open(policy_path, encoding="utf-8") as policy_file:
    policy=json.load(policy_file)
dev_policy=policy["development"]

configured_provider=os.getenv("LLM_PROVIDER", "auto")
gemini_model=os.getenv("GEMINI_MODEL", dev_policy["geminiModel"])
openrouter_model=os.getenv("OPENROUTER_MODEL", dev_policy["openrouterModel"])

gemini_keys=[]
for key in os.getenv("GEMINI_API_KEYS", "").split(","):
    key=key.strip()
    if key:
        gemini_keys.append(key)
if len(gemini_keys) == 0 and os.getenv("GEMINI_API_KEY"):
    gemini_keys.append(os.getenv("GEMINI_API_KEY").strip())

#auto uses the policy order, without gemini if there is no gemini key
provider_order=[]
if configured_provider == "auto":
    for name in dev_policy["providerOrder"]:
        if name != "gemini" or len(gemini_keys) > 0:
            provider_order.append(name)
else:
    provider_order.append(configured_provider)

provider_index=0 #provider used by the agents
key_index=0 #gemini key used by the agents


def current_provider():
    return provider_order[provider_index]


def get_llm():
    provider=current_provider()

    if provider == "gemini":
        if len(gemini_keys) == 0:
            raise EnvironmentError("No Gemini API key configured.")
        return LLM(model="gemini/"+gemini_model, api_key=gemini_keys[key_index])

    if provider == "openrouter":
        api_key=os.getenv("OPENROUTER_API_KEY")
        if not api_key:
            raise EnvironmentError("OPENROUTER_API_KEY is not configured.")
        return LLM(model="openrouter/"+openrouter_model, api_key=api_key, base_url="https://openrouter.ai/api/v1")

    raise ValueError("Unknown LLM_PROVIDER: "+provider)


#after an error, next gemini key, then next provider (False if there is none)
def next_gemini_key():
    global key_index
    global provider_index
    if current_provider() == "gemini":
        if key_index+1 < len(gemini_keys):
            key_index += 1
            return True
    if provider_index+1 < len(provider_order):
        provider_index += 1
        return True
    return False


def key_label():
    if current_provider() == "gemini":
        return "gemini key number "+str(key_index+1)
    return current_provider()


def llm_name():
    if current_provider() == "openrouter":
        return "openrouter/"+openrouter_model
    return "gemini/"+gemini_model
