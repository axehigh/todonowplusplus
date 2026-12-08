**Todonow++**   
A simple todo app sync with a textfile in dropbox.

<img width="422" height="363" 
  alt="image" src="https://github.com/user-attachments/assets/6c2ca9a1-4ce2-483d-b3ee-d00b559a5130" />

<img width="394" height="249" alt="image" src="https://github.com/user-attachments/assets/89af28b6-c84d-4928-b7e2-42fa177355fb" />

### Build Android
npm run build:android

### Deploy Android
With Android Studio.

### Deploy Android on Mac
npm run build:android && cd android && JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew :app:installDebug

## Dropbox
https://www.dropbox.com/developers/apps

### Dropbox App Key 
db-a318e6pi24hal9y

**History**
An idea I had many years ago was to wrap a todo mobile app 
around a text file so that I could add todo on the move 
as well when sitting on my desktop.

I created two versions for android, but eventually I lost interest in the project. 

I picked it up again now, and with Antigravity and Webstorm I quickly had the same features as before.