import os
import sys
from crewai import Agent, Task, Crew, Process
from llm import get_llm, call_crew
from pcdit_utils import load_shared, read_json


#the shared checker
root_dir=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
if root_dir not in sys.path:
    sys.path.append(root_dir)
from shared.checker.reference import check_example


checker_prompts=load_shared("prompts/checker-prompts.json") #load the prompts for the checker


#we creatz an agent to answer one short question, it never see the conversation
judge=Agent(
    role="PCDIT checker",
    goal="answer the question with json only",
    backstory="you check one answer of a novice programmer",
    llm=get_llm(),
    verbose=False,
    max_iter=1,
    max_retry_limit=0,
)


#replace <<name>> by its value
def fill(template, values):
    text=template
    for name in values:
        text=text.replace("<<"+name+">>", values[name])
    return text




#asks the judge, returns its json and None if not a json
def ask_judge(prompt):
    task=Task(description="{prompt}", expected_output="only the json object", agent=judge)
    crew=Crew(agents=[judge], tasks=[task], process=Process.sequential)
    result=call_crew(crew, {"prompt": prompt})
    return read_json(result.raw)

#if the example can't be read
def rewrite_example(input_text):
    data=ask_judge(fill(checker_prompts["rewriteExample"], {"input": input_text}))
    if data is None or type(data.get("value")) != str:
        return ""
    return data["value"].strip()



#C: returns match, mismatch or unparsed, not the real output
def check_c(problem_id, input_text, output_text):
    result=check_example(problem_id, input_text, output_text)
    if result["status"] == "unparsed" and result["reason"] == "input":
        rewritten=rewrite_example(input_text)
        if rewritten != "":
            result=check_example(problem_id, rewritten, output_text)
    return result["status"]

#list of the issue kinds
def kind_list(issues):
    kinds=[]
    for issue in issues:
        kinds.append(issue["kind"])
    return kinds



#part of the tutor prompt: end mode=don't correct, stage mode=one note per issue
def tutor_notes(check_mode, issues):
    if check_mode == "end":
        return "\n"+checker_prompts["endModeRule"]
    if len(issues) == 0:
        return ""
    text="\n"+checker_prompts["tutorNotesHeader"]+"\n"
    for issue in issues:
        note=checker_prompts["tutorNotes"][issue["kind"]]
        if "note" in issue:
            note=note.replace("<<note>>", issue["note"])
        text += "  - "+note+"\n"
    return text

 