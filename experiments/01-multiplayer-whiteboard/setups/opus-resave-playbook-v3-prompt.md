Sirro judged a run of whiteboard-assembly v2 as failed, 0 of 12 test cases, although that run put every file on disk byte for byte and passed the done check.

The reason: Sirro grades a run by comparing each answer with the stored correct output as text (case, spacing and a closing full stop aside). No model reads the answers. Your test cases have sentences as correct outputs ("Go to step 3. Run npm install."), and the running model said the same in other words, so every answer was marked wrong. Sirro's guide now says how grading works.

Do one thing: call sirro_playbook_guide with name whiteboard-assembly, then save the Playbook again under the same name with sirro_save_playbook.

- Change only what is needed so that every decision in a step yields its output in one exact form, and every test case's correct output is that exact form: for instance a step number, a stop line, or one fixed word the step names. No correct output may be a sentence a model could word another way.
- Keep the method as it is: the files arrive from the one pull command that sirro_playbook_start gives above the steps; no step fetches assets one by one or writes, retypes or edits a file.
- Keep it short enough for a 64k-token context.
- Do the dry run as the guide says, comparing answers as text.

Do not save the code assets or the Pack again: the Pack holds the Playbook by name. Do not change any file in this folder. Finish by printing the save receipt exactly as returned, gaps included.
