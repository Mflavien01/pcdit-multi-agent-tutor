import re


#guardrail 1(steps P,C,D), the tutor can write no code
def guardrail_for_no_code(output):
    try:
        if type(output) != str:
            output=output.raw
    except Exception as e:
        return (False, ("error retrieving the `raw` argument: "
                        f"\n{str(e)}\n"))

    if re.search(r"```|\bdef\s+\w+\s*\(", output):
        return (False,
                "do not write Python code, but instead ask a question or give a hint ")
    return (True, output)


#guardrail 2 (steps I,T), the tutor can quote one line of the code of the student, but can't an entire function
def guardrail_for_short_code(output):
    try:
        if type(output) != str:
            output=output.raw
    except Exception as e:
        return (False, ("error retrieving the `raw` argument: "
                        f"\n{str(e)}\n"))

    for block in re.findall(r"```(.*?)```", output, re.DOTALL):
        lines=[]
        for line in block.strip().split("\n"):
            if line.strip():
                lines.append(line)
        if len(lines) > 2: #the first line can be the name of the language
            return (False,
                    "do not write more than one line of code. quote one line of the code of the student, "
                    "or give a hint, but never write the corrected function")
    return (True, output)


#guardrails for each step
guardrails={"P": guardrail_for_no_code, "C": guardrail_for_no_code, "D": guardrail_for_no_code,
            "I": guardrail_for_short_code, "T": guardrail_for_short_code}
