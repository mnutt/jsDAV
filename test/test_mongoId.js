const { MongoClient, ObjectId } = require("mongodb");

async function main() {
    const client = await MongoClient.connect("mongodb://localhost:27017/testjs");
    try {
        const notes = client.db().collection("notes");
        const id = new ObjectId("5128addc99f186968ef971af");
        await notes.updateOne({ _id: id }, { $set: { content: "testje5" } });
        console.log(await notes.findOne({ _id: id }));
    } finally {
        await client.close();
    }
}

main().catch(function(err) { console.error(err); process.exitCode = 1; });
