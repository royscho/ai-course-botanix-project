# Email exploration with GraphRAG

Build a GraphRAG system using Botanix's [email dataset](data/emails.json).

Example questions:

- Who is in charge of the Centella project for Shannel?
- Why was the Sage delivery late?
- What do customers complain about most?
- How would losing Selssen as a supplier affect our sales to Buyfon?

Show the emails and investigation steps supporting your conclusions. A correct answer alone is not enough; make missing or conflicting evidence clear.

## Explore the results offline

After cloning, open [the dashboard](reports/index.html) in a browser. On GitHub, download the repository first because the code viewer displays HTML as source. Keep the reports folder together. No server, model or installation is needed to view these pages.

- [Dashboard](reports/index.html) compares the rules and hybrid routes on 91 saved questions. Filter by misses, improvements or local model calls.
- [Evidence report](reports/benchmark.html) compares graph retrieval and keyword overlap. Follow any source ID into the graph.
- [Interactive graph](reports/graph.html) shows the full NetworkX graph and individual neighborhoods. Try PU-317, a claim and then a SUPPORTS edge. Use the original [emails](data/emails.json) to check a message ID. The report bundle omits raw email text and addresses.

The dashboard uses a saved local run described in [HYBRID.md](HYBRID.md). From this directory, run `python build_reports.py` with the project environment to refresh the graph and four evidence comparisons from the bundled data. To replace the routing results as well, first run `python hybrid_benchmark.py --details > /tmp/botanix-results.json` on a supported Mac, then `python build_reports.py --measurements /tmp/botanix-results.json`. The exporter checks the question set, rule scores and token counts. Review new data before publishing.
