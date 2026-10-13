import os

#the session files are save in results
results_dir=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "results"))


def result_path(filename):
    os.makedirs(results_dir, exist_ok=True)
    return os.path.join(results_dir, filename)


class Stats:
    def __init__(self):
        self.calls=0 #number of crew.kickoff
        self.prompt_tokens=0
        self.completion_tokens=0
        self.total_tokens=0
        self.format_errors=0 #single agent that answer without a clear verdict
        self.seconds=0.0

    def add(self, usage, seconds):
        self.calls += 1
        self.seconds += seconds
        if usage is not None:
            self.prompt_tokens += usage.prompt_tokens
            self.completion_tokens += usage.completion_tokens
            self.total_tokens += usage.total_tokens

    def summary(self):
        return (f"crew calls: {self.calls} | "
                f"tokens: {self.total_tokens} (prompt {self.prompt_tokens}, answer {self.completion_tokens}) | "
                f"time in LLM calls: {round(self.seconds, 2)}s")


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
