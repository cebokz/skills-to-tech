/**
 * Free learning resource registry (spec Part E, §30).
 *
 * The AI may ONLY choose resources from this list - it can never invent a
 * course title, provider or URL. Every URL is checked live (checkResources,
 * run with the daily scrape); unreachable ones are marked unavailable and
 * never shown. No durations are claimed here - effort comes from the
 * friction estimate, not from course marketing.
 *
 * Fields: id, title, provider, url, topics (matching keywords), cost
 *   ('free' | 'free content, paid certificate'), needsComputer, mobileFriendly,
 *   needsAccount
 */
const RESOURCES = [
  // Python & automation
  { id: 'py4e', title: 'Python for Everybody', provider: 'University of Michigan (py4e.com)', url: 'https://www.py4e.com/lessons', topics: ['python', 'programming basics'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  { id: 'kaggle-python', title: 'Python', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/python', topics: ['python'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'kaggle-pandas', title: 'Pandas', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/pandas', topics: ['pandas', 'python data processing', 'data cleaning'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'atbs-excel', title: 'Automate the Boring Stuff - Working with Excel Spreadsheets', provider: 'Al Sweigart (free online book)', url: 'https://automatetheboringstuff.com/2e/chapter13/', topics: ['python excel automation', 'openpyxl', 'spreadsheet automation', 'report automation'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  { id: 'fcc-python', title: 'Scientific Computing with Python', provider: 'freeCodeCamp', url: 'https://www.freecodecamp.org/learn/scientific-computing-with-python/', topics: ['python'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  // Data / SQL / BI
  { id: 'kaggle-sql', title: 'Intro to SQL', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/intro-to-sql', topics: ['sql', 'querying data'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'sqlbolt', title: 'SQLBolt interactive lessons', provider: 'SQLBolt', url: 'https://sqlbolt.com/', topics: ['sql'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'khan-sql', title: 'Intro to SQL: Querying and managing data', provider: 'Khan Academy', url: 'https://www.khanacademy.org/computing/computer-programming/sql', topics: ['sql', 'databases'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'ms-powerbi', title: 'Power BI training', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-bi', topics: ['power bi', 'dashboards', 'business intelligence', 'dax', 'data visualisation'], cost: 'free content, paid certificate', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'kaggle-dataviz', title: 'Data Visualization', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/data-visualization', topics: ['data visualisation', 'charts', 'python'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'gcf-excel', title: 'Excel tutorials', provider: 'GCFGlobal', url: 'https://edu.gcfglobal.org/en/excel/', topics: ['excel', 'spreadsheets', 'formulas', 'pivot tables'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'khan-stats', title: 'Statistics and probability', provider: 'Khan Academy', url: 'https://www.khanacademy.org/math/statistics-probability', topics: ['statistics', 'data analysis'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'google-mlcc', title: 'Machine Learning Crash Course', provider: 'Google for Developers', url: 'https://developers.google.com/machine-learning/crash-course', topics: ['machine learning', 'ai'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'kaggle-ml', title: 'Intro to Machine Learning', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/intro-to-machine-learning', topics: ['machine learning'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  // Web / software
  { id: 'mdn-learn', title: 'Learn web development', provider: 'MDN Web Docs (Mozilla)', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development', topics: ['html', 'css', 'javascript', 'web development'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  { id: 'fcc-web', title: 'Responsive Web Design', provider: 'freeCodeCamp', url: 'https://www.freecodecamp.org/learn/2022/responsive-web-design/', topics: ['html', 'css', 'web development'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'gh-skills', title: 'GitHub Skills courses', provider: 'GitHub', url: 'https://skills.github.com/', topics: ['git', 'github', 'version control'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'docker-start', title: 'Docker - Get started', provider: 'Docker Docs', url: 'https://docs.docker.com/get-started/', topics: ['docker', 'containers', 'devops'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'linux-journey', title: 'Linux Journey', provider: 'linuxjourney.com', url: 'https://linuxjourney.com/', topics: ['linux', 'command line'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  // Cloud / infrastructure / security / support
  { id: 'ms-azure-fund', title: 'Azure Fundamentals learning path', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/paths/microsoft-azure-fundamentals-describe-cloud-concepts/', topics: ['cloud computing', 'azure'], cost: 'free content, paid certificate', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'netacad-cyber', title: 'Introduction to Cybersecurity', provider: 'Cisco Networking Academy', url: 'https://www.netacad.com/courses/introduction-to-cybersecurity', topics: ['cybersecurity', 'security basics'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: true },
  { id: 'netacad-network', title: 'Networking Basics', provider: 'Cisco Networking Academy', url: 'https://www.netacad.com/courses/networking-basics', topics: ['networking', 'network fundamentals'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: true },
  { id: 'messer-aplus', title: 'CompTIA A+ training videos', provider: 'Professor Messer', url: 'https://www.professormesser.com/free-a-plus-training/220-1201/220-1201-video/220-1201-training-course/', topics: ['it support', 'hardware', 'troubleshooting', 'help desk', 'comptia a+'], cost: 'free content, paid certificate', needsComputer: false, mobileFriendly: true, needsAccount: false },
  // Automation / ERP / business systems
  { id: 'ms-power-automate', title: 'Power Automate training', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-automate', topics: ['power automate', 'process automation', 'workflow automation'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'uipath-academy', title: 'UiPath Academy', provider: 'UiPath', url: 'https://academy.uipath.com/', topics: ['rpa', 'robotic process automation', 'uipath'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'sap-learning', title: 'SAP Learning (free learning journeys)', provider: 'SAP', url: 'https://learning.sap.com/', topics: ['sap', 'erp'], cost: 'free content, paid certificate', needsComputer: true, mobileFriendly: false, needsAccount: true },
  // Ways of working / product / marketing / QA
  { id: 'scrum-guide', title: 'The Scrum Guide', provider: 'Scrum.org / Scrum Inc.', url: 'https://scrumguides.org/scrum-guide.html', topics: ['scrum', 'agile'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'ga-skillshop', title: 'Google Analytics training', provider: 'Google Skillshop', url: 'https://skillshop.withgoogle.com/', topics: ['google analytics', 'digital marketing analytics', 'google ads'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: true },
  { id: 'istqb-ctfl', title: 'ISTQB Foundation Level syllabus', provider: 'ISTQB', url: 'https://www.istqb.org/certifications/certified-tester-foundation-level-ctfl-v4-0/', topics: ['software testing', 'qa', 'test cases'], cost: 'free content, paid certificate', needsComputer: false, mobileFriendly: true, needsAccount: false },
  // --- expanded 2026-12-01 (official docs + free provider training) ---
  { id: 'postman-docs', title: 'Postman Learning Center', provider: 'Postman', url: 'https://learning.postman.com/docs/getting-started/overview/', topics: ['postman', 'api testing', 'rest api'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'mdn-http', title: 'HTTP and web APIs', provider: 'MDN Web Docs (Mozilla)', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP', topics: ['http', 'rest api', 'apis', 'json'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'atlassian-agile', title: 'The Agile Coach', provider: 'Atlassian', url: 'https://www.atlassian.com/agile', topics: ['agile', 'scrum', 'kanban', 'jira', 'sprint planning'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'jira-guides', title: 'Jira guides', provider: 'Atlassian', url: 'https://www.atlassian.com/software/jira/guides', topics: ['jira', 'issue tracking'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'trailhead', title: 'Trailhead', provider: 'Salesforce', url: 'https://trailhead.salesforce.com/', topics: ['salesforce', 'crm'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: true },
  { id: 'dev-java', title: 'Learn Java', provider: 'Oracle (dev.java)', url: 'https://dev.java/learn/', topics: ['java'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  { id: 'ms-csharp', title: 'C# documentation and tutorials', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/dotnet/csharp/', topics: ['c#', '.net', 'dotnet'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'javascript-info', title: 'The Modern JavaScript Tutorial', provider: 'javascript.info', url: 'https://javascript.info/', topics: ['javascript', 'typescript basics', 'web development'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  { id: 'react-learn', title: 'Learn React', provider: 'react.dev', url: 'https://react.dev/learn', topics: ['react', 'frontend'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'node-learn', title: 'Learn Node.js', provider: 'nodejs.org', url: 'https://nodejs.org/en/learn', topics: ['node.js', 'backend', 'javascript'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'ms-vba', title: 'Getting started with VBA in Office', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/office/vba/library-reference/concepts/getting-started-with-vba-in-office', topics: ['vba', 'excel macros', 'office automation'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'ms-power-query', title: 'Power Query documentation', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-query/', topics: ['power query', 'data transformation', 'excel'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'ms-dax', title: 'DAX reference and guides', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/dax/', topics: ['dax', 'power bi'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'ms-power-apps', title: 'Power Apps training', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-apps', topics: ['power apps', 'low-code'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'ms-dynamics', title: 'Dynamics 365 training', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/dynamics365/', topics: ['dynamics 365', 'erp', 'crm'], cost: 'free content, paid certificate', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'ms-security-fund', title: 'Security, compliance and identity concepts', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/paths/describe-concepts-of-security-compliance-identity/', topics: ['security fundamentals', 'identity and access', 'compliance'], cost: 'free content, paid certificate', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'aws-skillbuilder', title: 'AWS Skill Builder (free courses)', provider: 'Amazon Web Services', url: 'https://skillbuilder.aws/', topics: ['aws', 'cloud computing'], cost: 'free content, paid certificate', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'gcp-skills', title: 'Google Cloud Skills Boost', provider: 'Google Cloud', url: 'https://www.cloudskillsboost.google/', topics: ['google cloud', 'gcp', 'bigquery', 'cloud computing'], cost: 'free content, paid certificate', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'tableau-training', title: 'Tableau free training videos', provider: 'Tableau', url: 'https://www.tableau.com/learn/training', topics: ['tableau', 'data visualisation', 'dashboards'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'kaggle-adv-sql', title: 'Advanced SQL', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/advanced-sql', topics: ['sql', 'joins', 'window functions'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'kaggle-cleaning', title: 'Data Cleaning', provider: 'Kaggle Learn', url: 'https://www.kaggle.com/learn/data-cleaning', topics: ['data cleaning', 'data quality', 'python'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'fcc-data-analysis', title: 'Data Analysis with Python', provider: 'freeCodeCamp', url: 'https://www.freecodecamp.org/learn/data-analysis-with-python/', topics: ['python data analysis', 'pandas', 'numpy'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'fcc-relational-db', title: 'Relational Database', provider: 'freeCodeCamp', url: 'https://www.freecodecamp.org/learn/relational-database/', topics: ['postgresql', 'sql', 'bash', 'databases'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'postgres-tutorial', title: 'PostgreSQL tutorial', provider: 'PostgreSQL', url: 'https://www.postgresql.org/docs/current/tutorial.html', topics: ['postgresql', 'database administration', 'sql'], cost: 'free', needsComputer: true, mobileFriendly: true, needsAccount: false },
  { id: 'mongodb-university', title: 'MongoDB University', provider: 'MongoDB', url: 'https://learn.mongodb.com/', topics: ['mongodb', 'nosql'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'servicenow-learning', title: 'ServiceNow learning', provider: 'ServiceNow', url: 'https://learning.servicenow.com/', topics: ['servicenow', 'itsm', 'incident management'], cost: 'free content, paid certificate', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'owasp-top10', title: 'OWASP Top 10', provider: 'OWASP Foundation', url: 'https://owasp.org/www-project-top-ten/', topics: ['web security', 'application security', 'vulnerabilities'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'hubspot-academy', title: 'HubSpot Academy', provider: 'HubSpot', url: 'https://academy.hubspot.com/', topics: ['digital marketing', 'inbound marketing', 'crm', 'email marketing', 'seo'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: true },
  { id: 'meta-blueprint', title: 'Meta Blueprint', provider: 'Meta', url: 'https://www.facebook.com/business/learn', topics: ['social media marketing', 'facebook ads', 'instagram'], cost: 'free content, paid certificate', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'figma-learn', title: 'Figma Learn', provider: 'Figma', url: 'https://help.figma.com/hc/en-us', topics: ['figma', 'ui design', 'ux design', 'prototyping'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'selenium-docs', title: 'Selenium documentation', provider: 'Selenium', url: 'https://www.selenium.dev/documentation/', topics: ['selenium', 'test automation'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'cypress-docs', title: 'Cypress documentation', provider: 'Cypress', url: 'https://docs.cypress.io/', topics: ['cypress', 'test automation', 'end-to-end testing'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'pro-git', title: 'Pro Git (free book)', provider: 'git-scm.com', url: 'https://git-scm.com/book/en/v2', topics: ['git', 'version control'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'terraform-tutorials', title: 'Terraform tutorials', provider: 'HashiCorp', url: 'https://developer.hashicorp.com/terraform/tutorials', topics: ['terraform', 'infrastructure as code'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'k8s-tutorials', title: 'Kubernetes tutorials', provider: 'kubernetes.io', url: 'https://kubernetes.io/docs/tutorials/', topics: ['kubernetes', 'containers', 'devops'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: false },
  { id: 'w3-python', title: 'Python tutorial', provider: 'W3Schools', url: 'https://www.w3schools.com/python/', topics: ['python'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  { id: 'w3-sql', title: 'SQL tutorial', provider: 'W3Schools', url: 'https://www.w3schools.com/sql/', topics: ['sql'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
  // Engineering design / CAD (added 2026-12-17)
  { id: 'onshape-cad-basics', title: 'CAD Basics', provider: 'Onshape (PTC)', url: 'https://learn.onshape.com/learning-paths/cad-basics', topics: ['cad', 'cad software', '3d modelling', '3d modeling', 'computer aided design', 'technical drawing'], cost: 'free', needsComputer: true, mobileFriendly: false, needsAccount: true },
  { id: 'khan-cs', title: 'Computer science basics', provider: 'Khan Academy', url: 'https://www.khanacademy.org/computing/computer-science', topics: ['algorithms', 'computer science fundamentals'], cost: 'free', needsComputer: false, mobileFriendly: true, needsAccount: false },
];

/**
 * Check every resource URL is reachable. Returns { id: true|false }.
 * (GET, follow redirects, 20s timeout - some providers reject HEAD.)
 */
async function checkResources() {
  const out = {};
  // 401/403 = the site is up but refuses automated checkers (fine for people);
  // 404/410/5xx/no answer = unavailable. 6 at a time + one retry, so a flaky
  // connection doesn't wrongly hide good resources.
  const probe = async (url) => {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'SkillsToTechBot/1.0 (+https://www.umncube.co.za/skillstotech/bot)' } });
    return res.status < 400 || res.status === 401 || res.status === 403;
  };
  const queue = [...RESOURCES];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const r = queue.shift();
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          try {
            ok = await probe(r.url);
          } catch {
            ok = false;
          }
        }
        out[r.id] = ok;
      }
    })
  );
  return out;
}

module.exports = { RESOURCES, checkResources };
