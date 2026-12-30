# First experiment

## Question

Can a development agent use Axiom to ship an improvement to Axiom with less information crossing the model boundary?

The unit of work is a verified change. Fix the base version before attempting the change. Use that base to inspect, implement and test a new dependency impact query. Given a Python definition, it should find indirect users, including tests, stop at a specified depth and handle cycles. Keep the inputs needed to replay the change. Require new tests that fail on the base, all tests passing on the result and identical source trees across the alternatives.

## Cost accounting

Measure the UTF-8 bytes and tokenizer counts of requests and responses separately. Include instructions sent by the agent, source it receives, new code it sends, diagnostics, verification and any failed attempts in the recorded boundary. Report what is excluded. Use a named tokenizer and publish the exact counting method. These measurements cannot establish API charges, hidden reasoning cost, learning time or autonomous developer speed.

Compare with a scripted conventional workflow that reads the files needed for the change, sends a targeted edit and runs the same tests. Give the baseline advance knowledge of the paths. Also report a strong baseline reading just the required source spans with advance knowledge of their locations. Do not claim savings over an alternative that wins. Check that all approaches have the required source evidence and produce the same verified change. Distinguish controlled replays from live interactions.

Separately report work done for a cold index, an unchanged query and an edit. Include setup and warm costs. Track parsed files and repeated timings, with machine and interpreter details. Time spent parsing and running tests is distinct from model input size. A faster claim needs measurements.

## Decision

Keep optimizations that save resources without losing the required evidence or failing verification. Record regressions, including setup overhead. Test changes against invalid instructions, stale source, failed checks, competing updates and reversal. Publish the results and a reproduction command in this repository.
