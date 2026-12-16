Answer the question with sources you actually read on the web.
Write the output "report" as Markdown: the answer, with each claim
followed by the id of its source in brackets, such as [s1].
Write the output "sources" as JSON, exactly in this shape:
{"answered": "full"|"partial"|"none", "sources": [{"id": "s1", "url": "https://...", "quote": "...", "claims": ["..."]}]}
Set "answered" to "full" when the report answers every part of the question,
"partial" when it answers only part, or "none" when it could not answer;
"none" fails the citation check. A "partial" answer whose quotes hold is
held for the operator's decision instead of failing.
Each "quote" is a sentence copied word for word from the page at "url"
that supports its "claims". Use only http or https URLs that are publicly
readable without signing in.
A quote may come from a PDF: the check reads a PDF as text. A scanned PDF
with no text layer is unreadable, so do not cite it.
Square brackets in the report are only for source ids such as [s1]:
every [id] must be in "sources" and every source must be cited at least
once. Give each id its own pair of brackets: write [s1][s2], never
[s1, s2]. Write any other bracketed text (regexes, checkboxes, tags like
verified or unknown) without square brackets, because the citation check
(citations-v9) reads every bracket outside code as a source id.

If you are given `in/failure.json` and `in/failure-<n>-citations.txt`,
each source they list is one the check could not confirm. Read the passage,
then either replace the quote with a sentence copied word for word from the
page, or replace the source with another page that holds it, or drop the
claim and the source together (every [id] and every source must still
match).
