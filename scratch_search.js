const fs = require('fs');
const lines = fs.readFileSync('src/app/profile/[token]/[memberId]/ProfileForm.tsx', 'utf8').split('\n');
lines.forEach((line, i) => {
  if (line.toLowerCase().includes('date of birth') || line.toLowerCase().includes('personal details')) {
    console.log(`${i+1}: ${line}`);
  }
});
