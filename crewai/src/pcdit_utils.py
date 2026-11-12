import os
import json
from jsonschema import Draft202012Validator
from llm import stats


max_hints=4 #for step D,I,T: after 4 hints, we move on; for P,C: use hintLimit
max_back=1 #we can go back from T to D only once (to avoid an infinite loop)


#the session files are save in results
results_dir=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "results"))
#shared folder of the repository
shared_dir=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "shared"))


def step_conversation(state):
    lines=[]
    for turn in state.history:
        if turn["step"] == state.step:
            lines.append("tutor: "+turn["tutor"])
            lines.append("student: "+turn["student"])
    if not lines:
        return "(nothing yet)"
    return "\n".join(lines)


def previous_work(state):
    if not state.results:
        return "(nothing yet)"
    lines=[]
    for step, answer in state.results.items():
        lines.append("step "+step+": "+answer)
    return "\n".join(lines)


def read_answer(step):
    if step == "I": #if the code has several lines
        print("\nwrite your Python code, and finish with a line that contains only END")
        lines=[]
        while True:
            line=input()
            if line.strip() == "END":
                break
            lines.append(line)
        return "\n".join(lines)
    return input("\nYOU: ")


#when we run a flow,if the API fails on all the keys, we save the session and stop
def run_with_safety(flow, partial_file):
    try:
        flow.kickoff()
    except Exception:
        print("\nthe API failed on all the keys: we stop here. Try again later or with another model/key")
        save_session_file(flow.state.history, partial_file)
        raise
    finally:
        print("\n--- LLM METRICS ---")
        print(stats.summary())


def result_path(filename):
    os.makedirs(results_dir, exist_ok=True)
    return os.path.join(results_dir, filename)


def parse_single(text):
    #answer of the agent that return verdict (next,hint or back) and then message
    lower=text.lower()
    verdict=None
    message=text.strip()

    start=lower.find("verdict:")
    if start != -1:
        line=lower[start+len("verdict:"):].split("\n")[0]
        word=line.replace("*", "").strip().split(" ")[0]
        if word in ["next", "hint", "back"]:
            verdict=word

    start=lower.find("message:")
    if start != -1:
        message=text[start+len("message:"):].strip()

    return verdict, message


def save_session_file(history, filename):
    content=""
    for turn in history:
        content += f"## Step {turn['step']}\n\ntutor: {turn['tutor']}\n\nstudent: {turn['student']}\n\n"
    path=result_path(filename)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    print("Session saved to:", path)


def load_shared(path):
    with open(os.path.join(shared_dir, path), encoding="utf-8") as f:
        return json.load(f)


#statement and first test of a problem of the dataset
def load_problem(problem_id):
    problem=load_shared("datasets/problems/"+problem_id+".json")
    first=problem["tests"][0]
    test_case=problem["functionName"]+"("+json.dumps(first["args"])[1:-1]+") -> "+json.dumps(first["expected"])
    return problem["statement"], test_case


#the llm can put the json inside ```json ... ```
def read_json(text):
    text=text.strip()
    if text.startswith("```"):
        text=text.strip("`")
        if text.startswith("json"):
            text=text[4:]
    try:
        data=json.loads(text)
    except Exception:
        return None
    if type(data) != dict:
        return None
    return data


#empty list=the json respects the shared schema
def missing_fields(data, schema_file):
    validator=Draft202012Validator(load_shared("schemas/"+schema_file))
    missing=[]
    for error in validator.iter_errors(data):
        place=""
        for part in error.path:
            place += str(part)+" "
        missing.append(place+error.message)
    return missing
