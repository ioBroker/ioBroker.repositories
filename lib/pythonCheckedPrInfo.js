'use strict';
const fs = require('node:fs');
const { addComment, addLabel, deleteComment, deleteLabel, getLabels, getAllComments } = require('../src/common.mts');

const LABEL_MISSING = 'python-check missing';
const LABEL_CHECKED = 'python-checked ✔';
const LABEL_FORWARD = '*📬';

// hidden markers used to identify comments created by this workflow
const MARKER_MISSING = '<!-- python-check-missing -->';
const MARKER_CHECKED = '<!-- python-checked -->';

function getPullRequestNumber() {
    if (process.env.GITHUB_REF && process.env.GITHUB_REF.match(/refs\/pull\/\d+\/merge/)) {
        const result = /refs\/pull\/(\d+)\/merge/g.exec(process.env.GITHUB_REF);
        if (!result) {
            throw new Error('Reference not found.');
        }
        return result[1];
    }
    if (process.env.GITHUB_EVENT_PATH) {
        const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
        return event.pull_request ? event.pull_request.number : event.issue ? event.issue.number : '';
    }

    throw new Error('Reference not found. process.env.GITHUB_REF and process.env.GITHUB_EVENT_PATH are not set!');
}

async function checkLabel(prID, label) {
    const lbls = await getLabels(prID);
    for (const lbl of lbls) {
        console.log(`checking "${lbl.name}"`);
        if (lbl.name === label) {
            return true;
        }
    }
    return false;
}

function getReminderDate() {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
}

function getMissingBody() {
    let body = `${MARKER_MISSING}\n`;
    body += `This adapter is written using PYTHON language. Adapters using python language must be reviewed by @GermanBluefox.\n\n`;
    body += `@GermanBluefox please review the python code of this adapter and request changes if required or attach label \`python-checked ✔\` if python code is ok and adapter can be accepted at repositories if other criterias are met.\n\n`;
    body += `reminder ${getReminderDate()}`;
    return body;
}

function getCheckedBody() {
    let body = `${MARKER_CHECKED}\n`;
    body += `Review of python code completed. Standard processing will continue.`;
    return body;
}

async function doIt() {
    const prID = getPullRequestNumber();

    console.log(`Process PR ${prID}`);

    if (!prID) {
        console.error('Cannot find PR');
        return Promise.reject('Cannot find PR');
    }

    const missingLabelIsSet = await checkLabel(prID, LABEL_MISSING);
    const checkedLabelIsSet = await checkLabel(prID, LABEL_CHECKED);
    console.log(`label "${LABEL_MISSING}" is ${missingLabelIsSet ? '' : 'NOT '}set.`);
    console.log(`label "${LABEL_CHECKED}" is ${checkedLabelIsSet ? '' : 'NOT '}set.`);

    const gitComments = await getAllComments(prID);
    const missingComment = gitComments.find(comment => comment.body.includes(MARKER_MISSING));
    const checkedComment = gitComments.find(comment => comment.body.includes(MARKER_CHECKED));
    console.log(`python-check-missing comment ${missingComment ? 'exists' : 'does NOT exist'}.`);
    console.log(`python-checked comment ${checkedComment ? 'exists' : 'does NOT exist'}.`);

    async function removeComment(comment, name) {
        if (!comment) {
            return;
        }
        try {
            console.log(`deleting ${name} comment ${comment.id} from PR ${prID}`);
            await deleteComment(prID, comment.id);
        } catch (e) {
            console.error(`warning: cannot delete ${name} comment from PR ${prID}:`);
            console.log(`           ${e}`);
        }
    }

    async function createComment(body, name) {
        try {
            console.log(`adding ${name} comment to PR ${prID}`);
            await addComment(prID, body);
        } catch (e) {
            console.error(`warning: cannot add ${name} comment to PR ${prID}:`);
            console.log(`           ${e}`);
        }
    }

    async function removeLabel(label) {
        try {
            console.log(`removing label "${label}" from PR ${prID}`);
            await deleteLabel(prID, label);
        } catch (e) {
            console.error(`warning: cannot remove label "${label}" from PR ${prID}:`);
            console.log(`           ${e}`);
        }
    }

    async function attachLabel(label) {
        try {
            console.log(`adding label "${label}" to PR ${prID}`);
            await addLabel(prID, [label]);
        } catch (e) {
            console.error(`warning: cannot add label "${label}" to PR ${prID}:`);
            console.log(`           ${e}`);
        }
    }

    if (checkedLabelIsSet) {
        // 'python-checked ✔' present: remove missing comment, remove 'python-check missing' label,
        // add '*📬' label, add checked comment if not already there
        await removeComment(missingComment, 'python-check-missing');
        if (missingLabelIsSet) {
            await removeLabel(LABEL_MISSING);
        }
        const forwardLabelIsSet = await checkLabel(prID, LABEL_FORWARD);
        if (!forwardLabelIsSet) {
            await attachLabel(LABEL_FORWARD);
        }
        if (!checkedComment) {
            await createComment(getCheckedBody(), 'python-checked');
        }
    } else if (missingLabelIsSet) {
        // 'python-check missing' present: add missing comment if not already there
        if (!missingComment) {
            await createComment(getMissingBody(), 'python-check-missing');
        }
    } else {
        // neither label present: remove any existing missing comment
        await removeComment(missingComment, 'python-check-missing');
    }

    return 'done';
}

// activate for debugging purposes
// process.env.GITHUB_REF = 'refs/pull/2725/merge';
// process.env.OWN_GITHUB_TOKEN = 'insert token';
// process.env.GITHUB_EVENT_PATH = __dirname + '/../event.json';

console.log(`process.env.GITHUB_REF        = ${process.env.GITHUB_REF}`);
console.log(`process.env.GITHUB_EVENT_PATH = ${process.env.GITHUB_EVENT_PATH}`);
console.log(`process.env.OWN_GITHUB_TOKEN  = ${(process.env.OWN_GITHUB_TOKEN || '').length}`);

doIt()
    .then(result => console.log(result))
    .catch(e => console.error(e));
