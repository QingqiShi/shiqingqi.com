Fetches data. Name the dataset and give its parameters:
{{datasets}}
financial_facts comes from data that the fund has stored. The fund fetches most of it once a day, and refresh: true fetches it again. prices comes from the source at each call.
In a result, now is the current time and fetchedAt is when that data was fetched, both in New York time.
A dataset that saves its data as a file in the research folder gives the file's path and a summary every time. Read the file with bash, for example with python3.
