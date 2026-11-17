import os
import json
import time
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


def current_model():
    if current_provider() == "openrouter":
        return openrouter_model
    return gemini_model


def llm_name():
    if current_provider() == "openrouter":
        return "openrouter/"+openrouter_model
    return "gemini/"+gemini_model








#we try to have the same metrics with langgraph for the comparaison
class Stats:
    def __init__(self):
        self.calls=0 #crew calls that worked
        self.failed_calls=0 #crew calls that failed (then we try the next key)
        self.prompt_tokens=0
        self.answer_tokens=0
        self.total_tokens=0
        self.seconds=0.0 #time in the LLM calls, failed ones included
        self.format_errors=0 #single agent that answer without a clear verdict
        self.json_errors=0 #answers of P or C that are not a json
        self.p_hints=0 #+1 each time the tutor answers in P without closing the step (same as langgraph)
        self.c_hints=0 #same for C
        self.d_hints=0 #same for D

    def add(self, usage, seconds):
        self.calls += 1
        self.seconds += seconds
        if usage is not None:
            self.prompt_tokens += usage.prompt_tokens
            self.answer_tokens += usage.completion_tokens
            self.total_tokens += usage.total_tokens

    def summary(self):
        return ("provider: "+current_provider()+" | model: "+current_model()+" | "
                f"calls: {self.calls} | failedCalls: {self.failed_calls} | "
                f"promptTokens: {self.prompt_tokens} | answerTokens: {self.answer_tokens} | totalTokens: {self.total_tokens} | "
                f"timeInLLMCallsSeconds: {round(self.seconds, 2)} | "
                f"invalidJson: {self.json_errors} | pHints: {self.p_hints} | cHints: {self.c_hints} | dHints: {self.d_hints}")


stats=Stats() #counts the calls, the tokens and the time of a run




#openrouter: same call again after these waits in seconds, only for 429 and 5..
retry_waits=[15, 30, 60, 90, 120]

def error_status(error):
    for name in ["status_code", "status"]:
        status=getattr(error, name, None)
        if type(status)==int:
            return status
    text=type(error).__name__+" "+str(error)
    if "429" in text or "rate limit" in text.lower() or "RateLimitError" in text:
        return 429
    return None






#waits and returns true if the same call can be tried again
def wait_for_retry(error, retry):
    if current_provider() !="openrouter" or retry >=len(retry_waits):
        return False
    status=error_status(error)
    if status is None or (status !=429 and status<500):
        return False
    wait=retry_waits[retry]
    print(f"OpenRouter {status}: retry {retry+1}/{len(retry_waits)} in {wait} s")
    time.sleep(wait)
    return True




#for all the LLM calls: counts calls, tokens, time ;if a call fails, we try the next key
def call_crew(crew, inputs):
    last_error=None
    retry=0 #retries of the same openrouter call
    while True: #ends with the result or when there is no next key
        for agent in crew.agents: #the agents of this crew use the current key
            agent.llm=get_llm()
        before=crew.calculate_usage_metrics() #the counters only grow, so we keep the value before the call
        start_time=time.time()
        try:
            result=crew.kickoff(inputs=inputs)
        except Exception as e:
            stats.failed_calls += 1
            stats.seconds += time.time()-start_time
            last_error=e
            if wait_for_retry(e, retry):
                retry +=1
                continue
            failed=key_label()
            if not next_gemini_key():
                break
            print("the call failed with "+failed+", we try "+key_label())
            continue
        used=result.token_usage.delta_since(before)
        stats.add(used, time.time()-start_time)
        return result
    raise RuntimeError(f"all API keys failed: {last_error}")




#one llm call with the raw prompt,counted like call_crew
def call_llm(prompt):
    last_error=None
    retry=0
    while True:
        llm=get_llm() #a new llm each time, so its token counter is only this call
        start_time=time.time()
        try:
            text=llm.call(prompt)
        except Exception as e:
            stats.failed_calls += 1
            stats.seconds += time.time()-start_time
            last_error=e
            if wait_for_retry(e, retry):
                retry += 1
                continue
            failed=key_label()
            if not next_gemini_key():
                break
            print("the call failed with "+failed+", we try "+key_label())
            continue
        stats.add(llm.get_token_usage_summary(), time.time()-start_time)
        return text
    raise RuntimeError(f"all API keys failed:{last_error}")

