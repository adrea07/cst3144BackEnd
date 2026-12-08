require('dotenv').config(); //env use
const { MongoClient, ObjectId } = require('mongodb');
const express = require('express');

const app = express();
app.use(express.json());
const path = require('path');

//configure cors
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS,POST,PUT,DELETE');
    res.setHeader('Access-Control-Allow-Headers',
        'Origin, Accept, X-Requested-With, Content-Type');
 
    if (req.method === 'OPTIONS') { //preflight request
        return res.sendStatus(200);
    }
    next();
});
const uri = process.env.MONGO_URI;

if (!uri) {
    throw new Error('MONGO_URI is missing from environment variables');
}

const client = new MongoClient(uri);
let db;
async function startServer() {
    try{
        await client.connect();
        console.log('connected successfully to MongoDB');
        db = client.db('webstore'); //table name
        //logger middleware
        app.use((req, res, next) => { 
            console.log(`[${new Date().toLocaleString()}] In comes a ${req.method} to ${req.originalUrl}`);
            next();
        });
        app.use(express.static(path.join(__dirname, 'static')));
        // only reached if the file was NOT found in the static folder
        app.use('/images', (req, res) => {
            res.status(404).send('Image not found');
        });

        //start root path
        app.get('/',(req,res) => {
            res.send('COREs after school class server is running, try /lessons');
        });

        //retrieve all records of table
        app.get('/lessons', async (req,res,next) => {
            try {
                const results = await db.collection('lessons').find({}).toArray();
                res.send(results); //also json
            } catch (err) {
                next(err);
            }
        });
        //retrieve teacher records
        app.get('/teachers', async (req, res, next) => {
            try {
                const teachers = await db.collection('teachers').find({}).toArray();
                res.json(teachers);
            } catch (err) {
                next(err);
            }
        });
        app.get('/teachers/:id/lessons', async (req, res, next) => {
            try {
                if (!ObjectId.isValid(req.params.id)) { //if entered id is invalid
                    return res.status(400).json({ error: 'Invalid teacher id' });
                }
                // find the teacher
                const teacher = await db.collection('teachers').findOne({ _id: new ObjectId(req.params.id) });
                if (!teacher) {
                    return res.status(404).json({ error: 'Teacher not found' });
                }
                // find every lesson of selected teacher
                const lessonIds = Array.isArray(teacher.lessons) ? teacher.lessons : [];   
                const lessons = await db.collection('lessons').find({ id: { $in: lessonIds } }).toArray(); //$in-mongo operator
                res.json(lessons);
            } catch (err) {
                next(err);
            }
        });
        app.get('/search', async (req, res, next) => {
            try {
                let lessons = await db.collection('lessons').find({}).toArray();
                // a teacher is selected in the dropdown, keep only their lessons
                if (ObjectId.isValid(req.query.teacher)) {
                    const teacher = await db.collection('teachers').findOne({ _id: new ObjectId(req.query.teacher) });
                    lessons = lessons.filter(lesson => teacher.lessons.includes(lesson.id)); //include-js check
                    //eg-http://localhost:3000/search?q=Math&teacher=6b0c912240f3a67cca3b8788
                }
                const words = (req.query.q || '').toLowerCase().split(/\s+/).filter(Boolean);
                res.json(lessons.filter(lesson => {//creates one big string with all the fields
                    const text = [
                        lesson.title, 
                        lesson.location,
                        lesson.lecturer, 
                        lesson.price, 
                        '€' + lesson.price, 
                        lesson.availableInventory
                    ].join(' ').toLowerCase();
                    return words.every(word => text.includes(word)); //all words entered to be matched
                }));
            } catch (err) {
            next(err);
            }
        });

        //insert new object
        app.post('/orders',async (req,res,next) => {
            try {
                const results = await db.collection('orders').insertOne(req.body);
                res.status(201).send({
                    msg: 'success',
                    insertedId: results.insertedId //_id of new order
                });
            } catch (err) {
                next(err);
            }
        });
        //update one object using its object id
        app.put('/lessons/:id', async (req,res,next) => {
            try{
                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).send({ msg: 'Invalid object id'});
                }
                const result = await db.collection('lessons').updateOne(
                    {_id: new ObjectId(req.params.id)},//match the inputed id to doc id.
                    { $set: req.body}
                );
                res.send(result.matchedCount === 1 ? { msg: 'success'} : { msg: 'error'});
            } catch (err) {
                next(err);
            }
        });

        // GET /enrolment/:lessonid : how many spaces have already been bought for one lesson
        app.get('/enrolment/:lessonid', async (req, res, next) => {
            try {
                const lessonId = Number(req.params.lessonid);//'' to int32
                // the lesson must exist
                const lesson = await db.collection('lessons').findOne({ id: lessonId });
                if (!lesson) {
                    return res.status(404).json({ error: 'Lesson not found' });
                }
                // all orders that contain this lesson
                const orders = await db.collection('orders').find({ 'lessons.lessonId': lessonId }).toArray();
                // add up the spaces bought for this lesson in each order
                let enrolment = 0;
                orders.forEach(order => {
                    order.lessons.forEach(item => {
                        if (item.lessonId === lessonId) {
                            enrolment += item.spaces;
                        }
                    });
                });

                res.json({ lessonId: lessonId, title: lesson.title, enrolment: enrolment });
            } catch (err) {
                next(err);
            }
        });
     
        const port = process.env.PORT || 6001;

        app.listen(port,() => {
            console.log(`express js running at ${port}`);
        });

    } catch (error) {
        console.log('mongo db connection error:',error.message);
    }
}
startServer();