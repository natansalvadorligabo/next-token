# next-token

A visual, real-model demo of how a language model writes text one token at a time, and why a small, focused context gets better attention than a large, noisy one.

## Language

**Token**:
The smallest piece of text the model reads and writes; usually a word fragment, not a whole word.
_Avoid_: Word, character

**Context**:
Everything the model sees before choosing the next token: the starting text plus every token generated so far.
_Avoid_: Memory, history, conversation

**Generation step**:
One round in which the model looks at the whole Context and picks exactly one new Token.
_Avoid_: Iteration, tick, turn

**Candidate**:
A Token the model considered at a Generation step, shown with its probability.
_Avoid_: Option, suggestion, prediction

**Attention**:
How much each Token already in the Context weighs on the choice of the next Token.
_Avoid_: Focus, importance, weight
