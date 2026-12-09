# next-token

A visual, real-model demo of how a language model writes text one token at a time, and why a small, focused context gets better attention than a large, noisy one.

## Language

**Token**:
The smallest piece of text the model reads and writes; usually a word fragment, not a whole word.
_Avoid_: Word, character

**Seed text**:
The starting text the visitor picks or types, which the model continues. In the Context it comes after any Noise and before every generated Token.
_Avoid_: Prompt, starting text

**Context**:
Everything the model sees before choosing the next token: any Noise, the Seed text, and every token generated so far.
_Avoid_: Memory, history, conversation

**Generation step**:
One round in which the model looks at the whole Context and picks exactly one new Token.
_Avoid_: Iteration, tick, turn

**Candidate**:
A Token the model considered at a Generation step, shown with its probability.
_Avoid_: Option, suggestion, prediction

**Attention**:
The model's internal mechanism for weighing every Token in the Context when picking the next one. Not shown directly; approximated by Influence.
_Avoid_: Focus, importance, weight

**Influence**:
How much the probability of a chosen Token drops when one earlier Token is removed from the Context. It is the app's visible stand-in for Attention.
_Avoid_: Attention (when meaning this measurement), relevance, saliency

**Noise**:
Text added to the Context that has nothing to do with the task, used to show Influence spreading thin.
_Avoid_: Filler, junk, distraction

**Forced token**:
A Candidate the user picks in place of the model's own choice, sending the text down a different path.
_Avoid_: Override, branch, edit
