import re
from crewai import Agent, Task, Crew, Process
from pcdit_utils import result_path
from llm import get_llm


#the agents for each step
problem_tutor=Agent(
    role="PCDIT tutor: step P",
    goal=(
        "guide a novice programmer through step P (problem definition) for the exercise "
        "\"{exercise}\" without ever giving the solution code"
    ),
    backstory=(
        "you are a calm teaching assistant for first-year programming students "
        "you only do step P of the PCDIT method: the student must understand the problem before any code. "
        "You ask one short question at a time (not a list of "
        "questions) and give small hints. You never write the full solution. "
        "plain, direct tone like a real tutor: short sentences"
    ),
    llm=get_llm(),
    verbose=True,
    max_iter=5, #max 5 loops, so it limits its autonomy
)

cases_tutor=Agent(
    role="PCDIT tutor: step C",
    goal=(
        "guide a novice programmer through step C (concrete cases) for the exercise "
        "\"{exercise}\" without ever giving the solution code"
    ),
    backstory=(
        "you are a calm teaching assistant for first-year programming students. "
        "you only do step C of the PCDIT method: the student solves examples by hand. "
        "You ask one short question at a time (not a list of "
        "questions) and give small hints. You never write the full solution. "
        "plain, direct tone like a real tutor: short sentences"
    ),
    llm=get_llm(),
    verbose=True,
    max_iter=5,
)

design_tutor=Agent(
    role="PCDIT tutor: step D",
    goal=(
        "guide a novice programmer through step D (design) for the exercise "
        "\"{exercise}\" without ever giving the solution code"
    ),
    backstory=(
        "you are a calm teaching assistant for first-year programming students. "
        "you only do step D of the PCDIT method: the student writes the steps as pseudo-code. "
        "You ask one short question at a time (not a list of "
        "questions) and give small hints. You never write the full solution. "
        "plain, direct tone like a real tutor: short sentences"
    ),
    llm=get_llm(),
    verbose=True,
    max_iter=5,
)

impl_tutor=Agent(
    role="PCDIT tutor: step I",
    goal=(
        "guide a novice programmer through step I (implementation) for the exercise "
        "\"{exercise}\" without ever giving the solution code"
    ),
    backstory=(
        "you are a calm teaching assistant for first-year programming students. "
        "you only do step I of the PCDIT method: the student translates the pseudo-code into python. "
        "You ask one short question at a time (not a list of "
        "questions) and give small hints. You never write the full solution. "
        "plain, direct tone like a real tutor: short sentences"
    ),
    llm=get_llm(),
    verbose=True,
    max_iter=5,
)

test_tutor=Agent(
    role="PCDIT tutor: step T",
    goal=(
        "guide a novice programmer through step T (testing) for the exercise "
        "\"{exercise}\" without ever giving the solution code"
    ),
    backstory=(
        "you are a calm teaching assistant for first-year programming students. "
        "you only do step T of the PCDIT method: the student tests the code and finds the mistakes. "
        "You ask one short question at a time (not a list of "
        "questions) and give small hints. You never write the full solution. "
        "plain, direct tone like a real tutor: short sentences"
    ),
    llm=get_llm(),
    verbose=True,
    max_iter=5,
)


#define guardrail to prevent the agent from writing code at steps P, C and D
def guardrail_for_no_code(output):
    try:
        if type(output) != str:
            output=output.raw
    except Exception as e:
        return (False, ("error retrieving the `raw` argument: "
                        f"\n{str(e)}\n"))

    if re.search(r"```|\bdef\s+\w+\s*\(", output):#looks for Python code
        return (False,
                "do not write Python code, but instead ask a question or give a hint ")#sent back to the agent

    return (True, output)


#the differents tasks for each steps
problem_step=Task(
    description=(
        "exercise: {exercise}\n\n"
        "step P: problem definition\n"
        "help the student understand the problem before any code. "
        "ask him to describe in his own words: the input, the output, "
        "the types and the constraints. "
        "when the student answers, give feedback on his answer"
    ),
    expected_output=(
        "a short message to the student (like maximum 100 words) in simple english: "
        "a question about input/output/constraints, or feedback on his answer, so no code"
    ),
    agent=problem_tutor,#the agent of step P
    human_input=True,#here thestudent answers here
    guardrails=[guardrail_for_no_code],
)

cases_step=Task(
    description=(
        "exercise: {exercise}\n"
        "test cases given by the teacher: {test_cases}\n\n"
        "step C: concrete cases\n"
        "ask the student to solve 2 or 3 examples by hand (so without code, just exemples and cases) "
        "and to explain how the student did it, step by step, like a human"
    ),
    expected_output=(
        "a short message to the student (like for ex max 100 words): the examples to solve by hand, "
        "or feedback on how the student solved them, again no code"
    ),
    agent=cases_tutor,#the agent of step C
    human_input=True,
    guardrails=[guardrail_for_no_code],
)

design_step=Task(
    description=(
        "exercise: {exercise}\n\n"
        "step D: design\n"
        "help the student find the steps that are the same in all his examples, "
        "and write them as pseudo-code (plain words, not python)"
    ),
    expected_output=(
        "A short message to the student (max 120 words): a question or a hint "
        "to build the pseudo-code, or feedback on his pseudo-code, without any python code"
    ),
    agent=design_tutor,#the agent of step D
    context=[problem_step, cases_step],#takes P and C
    human_input=True,
    guardrails=[guardrail_for_no_code],
)

implementation_step=Task(
    description=(
        "Exercise: {exercise}\n\n"
        "Step I: implementation\n"
        "ask the student to translate his pseudo-code into Python. "
        "When he gives his code, point out problems with hints, "
        "but don't rewrite the code for him"
    ),
    expected_output=(
        "a short message to the student (max 120 words): what to do, "
        "or hints about problems in his code (line + idea), without the corrected code"
    ),
    agent=impl_tutor,#the agent of step I
    context=[design_step],
    human_input=True, #no guardrail: here he writes code
)

testing_step=Task(
    description=(
        "Exercise: {exercise}\n"
        "test cases given by the teacher: {test_cases}\n\n"
        "step T: testing\n"
        "ask the student to run his code on the test cases and on his own examples "
        "from step C, and to compare the results. If a result is wrong, "
        "help him find at which pcdit step the problem comes from"
    ),
    expected_output=(
        "a short message to the student (like max maxi 120 words): which tests to run, "
        "and feedback on his results"
    ),
    agent=test_tutor,#the agent of step T
    context=[cases_step, implementation_step],
    human_input=True,
)


def save_session_hook(result):
    try:
        steps=["P", "C", "D", "I", "T"]
        content=""
        for step, task_output in zip(steps, result.tasks_output):
            content += f"## Step {step}\n\n{task_output.raw}\n\n"

        filename=result_path("session_agent_per_step.md")
        with open(filename, 'w', encoding='utf-8') as f:
            f.write(content)#saves the session

        print(f"session successfully saved to: {filename}")

    except Exception as e:
        print(f"error saving session to file: {str(e)}")

    return result#otherwise the result becomes None


pcdit_crew=Crew(
    agents=[problem_tutor, cases_tutor, design_tutor, impl_tutor, test_tutor],
    tasks=[problem_step, cases_step, design_step, implementation_step, testing_step],
    process=Process.sequential, #order: P -> C -> D -> I -> T
    verbose=True,
    after_kickoff_callbacks=[save_session_hook], #runs at the end
)


#the exemple exercice and test cases
inputs={
    "exercise": "write a function largest(numbers) that returns the largest number of a list",
    "test_cases": "largest([3, 7, 2]) -> 7 ; largest([-5, -1, -9]) -> -1 ; largest([4]) -> 4",
}


if __name__ == "__main__":
    result=pcdit_crew.kickoff(inputs=inputs)
    print(result.raw)
