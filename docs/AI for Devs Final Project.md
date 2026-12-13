# **Modernizing Botanix with AI**

Botanix is a botanical deep-tech company based in France. They perform R\&D as well as production for plants in the cosmetic and pharmaceutical space.

Recently Botanix has been “getting into AI” with mixed results. They’ve reached out to industry experts (you) to help them. Their main goals are to:

1. Automate mundane tasks  
2. Easily find important information buried in emails

However, they are very cost conscious, so they can’t afford inefficient token use. Furthermore, mistakes in retrieved information can be costly, so they expect to see ‘proof’ in results, and not just the final answer.

To help them, Botanix has laid out two tasks they want help in below.

Link for both projects: [here](https://github.com/JonaCodes/ai-course-botanix-project)

## **Task 1: Supplier Explorer Agent**

Botanix uses the (fictional) *Field & Petal* catalog to find supplies for its operations. This catalog showcases several suppliers often selling the same plants, though some suppliers might offer better rates. In the past, Botanix employees had to review the catalog manually every day to find the best deals. Now they built an agent to help them.

Because the catalog has no API or MCP, Botanix’s agent navigates the webpage by looking at the elements and clicking, much like a human would. It works, but it’s not always accurate, it’s sometimes slow, and it can often take hundreds of thousands of tokens, sometimes over a million.

Here is an example request for the agent: 

```
i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?
```

The correct answer is **\$23.85**, which is combined from two suppliers:

* Juniper & Row: 1.5kg at \$14.25  
* Stone Mill Botanicals: 500g at \$9.60

The existing agent doesn’t always get this right, and it always wastes over 500K tokens just to complete this one task. One of Botanix’s consultants suggested they can easily cut that in half by optimizing the agent, and even consistently get to \<50K tokens used for this one prompt (90% reduction\!)

Your task is not only to optimize this agent, but also to set up tests for it to “prove” that it works.

## **Task 2: Email Exploration**

Botanix is an email-first company. They discuss everything there internally, as well as externally with their suppliers and customers. Often, management has questions that could easily be answered by looking through their emails \- but there are hundreds of employees and thousands of emails, so it’s hard to keep track manually.

Example questions:

* *Who is in charge of the Centella project?*  
* *Why was the Sage delivery late?*  
* *What do customers often complain about?*  
* *How would losing Selssen as a supplier affect our sales to Buyfon?*

Botanix management doesn’t care about the UI, but they do want to see *proof* of where the answers came from \- i.e. a trace of emails leading to the answers. Simply answering (even if the answer is correct) is not enough for them.