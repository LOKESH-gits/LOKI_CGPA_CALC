// LOKI_CGPA CALC — default syllabus data (Pondicherry University, transcribed from the supplied screenshots).
// Shared by the browser and the server. The creator can override any semester from Creator Studio.
//
// Course line format:  CODE|Title|credits[|kind]
//   kind  (omitted)  -> core course, grade required (credits 0 => non-credit, ignored in GPA)
//         elective   -> elective inside the printed semester total, grade required (title editable by student)
//         extra      -> open elective listed outside the printed total (optional, title editable)

export const DEPT_ORDER = ['CSE', 'IT', 'ECE', 'AIDS', 'BME'];
export const YEAR_LABELS = ['First year', 'Second year', 'Third year', 'Final year'];

export const DEFAULT_SCALE = { 'A+': 10, 'A': 9, 'B+': 8, 'B': 7, 'C+': 6, 'C': 5, 'D': 4, 'F': 0 };
export const SCALE_RANGES = {
  'A+': '91-100', 'A': '81-90', 'B+': '71-80', 'B': '61-70', 'C+': '51-60', 'C': '46-50', 'D': '40-45', 'F': '<40',
};

const P = (txt) =>
  txt.trim().split('\n').map((line) => {
    const [code, title, cr, kind] = line.trim().split('|');
    const credits = parseFloat(cr);
    return { code, title, credits, kind: kind || (credits === 0 ? 'noncredit' : 'core') };
  });
const S = (printedTotal, txt) => ({ printedTotal, courses: P(txt) });

/* ------------------------------------------------------------------ IT */
const IT = {
  1: S(18, `
ITBS101|Mathematics-I|4
ITBS102|Physics|3
ITES103|Basic Electronics Engineering|3
ITBL101|Physics Lab|2
ITEL102|Basic Electronics Lab|2
ITEL103|Engineering Graphics and Design Lab|3
ITHL104|Design Thinking|1
ITAU105|IDEA Workshop Lab|0`),
  2: S(23, `
ITHS201|English|3
ITBS202|Mathematics-II|4
ITBS203|Chemistry|3
ITES204|Programming for Problem Solving|3
ITHS205|Universal Human Values II|3
ITBL201|Chemistry Lab|2
ITEL202|Programming for Problem Solving Lab|2
ITEL203|Workshop / Manufacturing Lab|3
ITAU204|Sports and Yoga|0`),
  3: S(24, `
ITBS301|Mathematics-III|3
ITES302|Digital Electronics and System|3
ITPC303|Data Structures and Algorithms|3
ITPC304|Object Oriented Programming|3
ITES305|Communication Engineering|3
ITPC306|Computer Organization and Architecture|3
ITPL301|Data Structures and Algorithms Lab|2
ITPL302|Object Oriented Programming Lab|2
ITEL303|Communication Engineering Lab|2`),
  4: S(25, `
ITBS401|Discrete Mathematics|4
ITPC402|Theory of Computation|3
ITPC403|Information Coding Techniques|3
ITPC404|Database Management Systems|3
ITPC405|Web Technology|3
ITPC406|Operating Systems|3
ITMC407|Environmental Science|0
ITPL401|Database Management Systems Lab|2
ITPL402|Web Technology Lab|2
ITPL403|Operating Systems Lab|2`),
  5: S(21, `
ITPC501|Computer Networks|3
ITPC502|Cloud Computing|3
ITPC503|Distributed Computing|3
ITPC504|Embedded Systems and IoT|3
ITHS505|Principles of Management|3
ITMC506|Constitution of India|0
ITPL501|Computer Networks Lab|2
ITPL502|Cloud Computing Lab|2
ITPL503|Embedded Systems and IoT Lab|2`),
  6: S(23, `
ITPC601|Artificial Intelligence|3
ITPC602|Software Engineering|3
ITPC603|Compiler Design|3
ITPEXXX|Professional Elective-I|3|elective
ITPEXXX|Professional Elective-II|3|elective
ITHS604|Human Resource Management|3
ITPL601|Artificial Intelligence Lab|2
ITPROJ602|Mini Project|3`),
  7: S(19, `
ITHS701|Organizational Behavior|3
ITPC702|Cyber Security|3
ITPEXXX|Professional Elective-III|3|elective
ITPEXXX|Professional Elective-IV|3|elective
ITPROJ701|Seminar|1
ITPROJ702|Project I|6`),
  8: S(16, `
ITOEXXX|Open Elective-I|3|elective
ITOEXXX|Open Elective-II|3|elective
ITOEXXX|Open Elective-III|3|elective
ITPROJ801|Internship|1
ITPROJ802|Project II|6`),
};

/* ----------------------------------------------------------------- CSE */
const CSE = {
  1: S(19.5, `
MAA101|Mathematics I|4
PHA101|Physics|4
CYA101|Chemistry|4
HSA101|English for Communication|3
MEA101|Workshop and Manufacturing Practice|1.5
PHA102|Physics Laboratory|1.5
CYA102|Chemistry Laboratory|1.5`),
  2: S(17, `
MAA102|Mathematics II|4
EEA101|Basic Electrical Engineering|4
CSA101|Programming for Problem Solving|3
MEA102|Engineering Graphics and Computer Aided Drawing|3
CEA101|Environmental Science|0
EEA102|Basic Electrical Engineering Laboratory|1.5
CSA102|Programming Laboratory|1.5`),
  3: S(19.5, `
SHA101|Biology for Engineers|2
ECA135|Electronic Devices and Digital Systems|3
CSA103|Computer Organization and Architecture|4
CSA104|Data Structures|3
CSA105|Object Oriented Programming Languages|3
ECA136|Electronic Devices and Digital Systems Laboratory|1.5
CSA106|Data Structures Laboratory|1.5
CSA107|Object Oriented Programming Languages Laboratory|1.5
SHA102|Indian Constitution|0
ZZA3XX|Open Elective Course|3|extra`),
  4: S(21.5, `
MAA106|Mathematics for Computing|4
CSA108|Operating Systems|3
CSA109|Design and Analysis of Algorithms|3
CSA110|Database Management Systems|3
CSA111|Software Engineering|4
CSA112|Operating System Laboratory|1.5
CSA113|Design and Analysis of Algorithms Laboratory|1.5
CSA114|Database Management Systems Laboratory|1.5
ZZA3XX|Open Elective Course|3|extra`),
  5: S(19, `
HSA102|Industrial Economics and Management|3
CSA115|Platform Technologies|3
CSA116|Computer Networks|3
CSA117|Automata Theory and Compiler Design|4
CSA2XX|Professional Elective Course - I|3|elective
CSA118|Platform Technologies Laboratory|1.5
CSA119|Computer Networks Laboratory|1.5
SHA103|Essence of Indian Traditional Knowledge|0
ZZA3XX|Open Elective Course|3|extra`),
  6: S(21, `
EPA101|Entrepreneurship|2
CSA120|Microprocessors and Microcontrollers|3
CSA121|Web Technologies|3
CSA122|Information Security|4
CSA2XX|Professional Elective Course - II|3|elective
CSA2XX|Professional Elective Course - III|3|elective
CSA123|Microprocessors and Microcontrollers Laboratory|1.5
CSA124|Web Technologies Laboratory|1.5
ZZA3XX|Open Elective Course|3|extra`),
  7: S(19.5, `
CSA125|Artificial Intelligence|3
CSA126|Parallel and Distributed Systems|4
CSA127|Data Science Essentials|4
CSA2XX|Professional Elective Course - IV|3|elective
CSA2XX|Professional Elective Course - V|3|elective
CSA128|Artificial Intelligence Laboratory|1.5
CSA129|Seminar|1
CSA130|Professional Ethics|0
ZZA3XX|Open Elective Course|3|extra`),
  8: S(15, `
SWA3XX|Open Elective through SWAYAM|2|elective
SWA3XX|Open Elective through SWAYAM|2|elective
CSA131|Comprehensive Test|1
CSA132|Internship|2
CSA133|Project Work|8`),
};

/* ---------------------------------------------------------------- AIDS */
const AIDS = {
  1: S(18, `
ADBS101|Mathematics-I|4
ADBS102|Physics|3
ADES103|Basic Electronics Engineering|3
ADBL101|Physics Lab|2
ADEL102|Basic Electronics Lab|2
ADEL103|Engineering Graphics & Design Lab|3
ADHL104|Design Thinking|1
ADAU105|IDEA Lab Workshop|0`),
  2: S(23, `
ADHS201|English|3
ADBS202|Mathematics-II|4
ADBS203|Chemistry|3
ADES204|Programming for Problem Solving|3
ADHS205|Universal Human Values-II|3
ADBL201|Chemistry Lab|2
ADEL202|Programming for Problem Solving Lab|2
ADEL203|Workshop/Manufacturing Lab|3
ADAU204|Sports and Yoga|0`),
  3: S(25, `
ADHS301|Effective Technical Communication|3
ADBS302|Mathematics-III (Probability and Statistics)|4
ADES303|Digital System Design|3
ADES304|Data Structures and Algorithms|3
ADPC305|Database Management System|3
ADHS306|Engineering Economics|3
ADEL301|Digital System Design Lab|2
ADEL302|Data Structure and Algorithms Lab|2
ADPL303|Database Management System Lab|2`),
  4: S(26, `
ADMC401|Environmental Science|0
ADPC402|Theory of Computation|3
ADPC403|Statistical Analysis and Computing|3
ADPC404|Introduction to Data Analytics and Visualization|3
ADPC405|Discrete Mathematics|3
ADPC406|Operating Systems|3
ADPC407|Computer Organization and Architecture|3
ADPL401|Statistical Lab (R and SPSS)|2
ADPL402|Data Analytics and Visualization Lab|2
ADPL403|Operating Systems Lab|2
ADPROJ404|Minor Project|2`),
  5: S(24, `
ADPC501|Artificial Intelligence|3
ADPC502|Computer Networks|3
ADPC503|Large Data Sets Management|3
ADPEXXX|Professional Elective-I|3|elective
ADOEXXX|Open Elective-I|3|elective
ADHS504|Entrepreneurship and Startups|3
ADAU505|Indian Constitution|0
ADPL501|Artificial Intelligence Lab|2
ADPL502|Computer Networks Lab|2
ADPL503|Large Data Sets Management Lab|2`),
  6: S(24, `
ADPC601|Introduction to IoT and Embedded Systems|3
ADPC602|Data and Internet Security|3
ADPC603|Cloud Computing|3
ADPC604|Machine Learning|3
ADPEXXX|Professional Elective-II|3|elective
ADOEXXX|Open Elective-II|3|elective
ADPL601|IoT and Embedded Systems Lab|2
ADPL602|Machine Learning Lab|2
ADPROJ603|Summer Internship - I|2`),
  7: S(18, `
ADPEXXX|Professional Elective-III|3|elective
ADPEXXX|Professional Elective-IV|3|elective
ADOEXXX|Open Elective-III|3|elective
ADOEXXX|Open Elective-IV|3|elective
ADPROJ701|Project-I|3
ADPROJ702|Summer Internship - II|3`),
  8: S(16, `
ADPEXXX|Professional Elective-V|3|elective
ADPEXXX|Professional Elective-VI|3|elective
ADOEXXX|Open Elective-V|3|elective
ADPROJ801|Project-II|7`),
};

/* ----------------------------------------------------------------- BME */
const BME = {
  1: S(19, `
BSCT101|Chemistry|3
BSCT102|Mathematics-I|4
ESCT102|Programming for Problem Solving|3
BSCT103|Biology for Engineers|3
BSCP101|Chemistry Laboratory|1
ESCP101|Engineering Graphics & Design|3
ESCP102|Programming for Problem Solving Laboratory|1
ESCP103|Design Thinking|1
AUC001|IDEA Lab Workshop|0`),
  2: S(21, `
BSCT104|Physics|4
BSCT105|Mathematics-II|4
ESCT104|Basic Electrical Engineering|3
HSMC101|English for Technical Writing|3
HSMC102|Universal Human Values-II|3
BSCP104|Physics Laboratory|1
ESCP104|Basic Electrical Engineering Laboratory|1
ESCP105|Digital Fabrication|2
AUC002|Sports and Yoga|0`),
  3: S(22, `
BMPCT301|Human Anatomy and Physiology|3
BMPCT302|Transforms and Partial Differential Equation|4
BMPCT303|Immunology and Pathology|3
BMPCT304|Biosignals and Systems|3
BMPCT305|Electronic Devices and Circuits|3
BSC-201|Nano Science and Technology|3
BMPCL301|Human Anatomy and Physiology Lab|1
BMPCL302|Electronics Device & Circuits Lab|1
BMPCL303|Immunology & Pathology Lab|1
AUC003|Indian Constitution & Knowledge Systems|0`),
  4: S(22, `
BMPCT401|Probability and Random Process|4
BMPCT402|Biomedical Sensors and Transducers|3
BMPCT403|Medical Instrumentation|3
BMPCT404|Biochemistry|3
BMPCT405|Linear Integrated Circuits|3
BSC-207|Medical Physics|3
BMPCL401|Biomedical Sensors and Transducers Lab|1
BMPCL402|Medical Instrumentation Lab|1
BMPCL403|Biochemistry Lab|1
AUC004|Environmental Science|0`),
  5: S(21, `
BMPCT501|Biomedical Signal Processing|3
BMPCT502|Diagnostic Instrumentation|3
BMPCT503|Microprocessor and Microcontroller|3
BMPCT504|Biomechanics and Bio fluids|3
BMPCT505|Medical Image Technique|3
BMPCT506|Biomaterials|3
BMPCL501|Biomedical Signal Processing Lab|1
BMPCL502|Diagnostic Instrumentation Lab|1
BMPCL503|Microprocessor and Microcontroller Lab|1
AUC005|Introduction to Women and Gender Studies|0`),
  6: S(22, `
BMPCT601|Therapeutic Instrumentation|3
BMPCT602|Medical Embedded System|3
BMPEC16X|Program Elective - 01|3|elective
BMPEC26X|Program Elective - 02|3|elective
BMPEC36X|Program Elective - 03|3|elective
BMOEC16X|Open Elective - 01|3|elective
BMPCL601|Therapeutic Instrumentation Lab|1
BMPCL602|Medical Embedded System Lab|1
BMPW601|Micro Project|2`),
  // NOTE: the screenshot prints a semester VII total of 18, but the listed credits add up to 17
  // (3+3+3+3+3+2). The listed per-course credits are used; Creator Studio flags the mismatch.
  7: S(18, `
BMPEC47X|Program Elective-4|3|elective
BMPEC57X|Program Elective-5|3|elective
BMOEC27X|Open Elective-2|3|elective
HSMC-03|Entrepreneurship Development|3
BMPW701|Mini Project|3
BMINT701|Internship|2`),
  8: S(18, `
BMPEC68X|Program Elective-6|3|elective
BMOEC38X|Open Elective-3|3|elective
BMPW801|Major Project|12`),
};

/* ----------------------------------------------------------------- ECE */
const ECE = {
  1: S(19, `
BSCT101|Chemistry|3
BSCP101|Chemistry Laboratory|1
BSCT102|Mathematics-I|4
ESCP101|Engineering Graphics & Design|3
ESCT102|Programming for Problem Solving|3
ESCP102|Programming for Problem Solving Laboratory|1
BSCT103|Biology for Engineers|3
ESCP103|Design Thinking|1
AU-101|IDEA Lab Workshop|0`),
  2: S(21, `
BSCT104|Physics|4
BSCP104|Physics Laboratory|1
BSCT105|Mathematics-II|4
ESCT104|Basic Electrical Engineering|3
ESCP104|Basic Electrical Engineering Laboratory|1
ESCP105|Digital Fabrication|2
HSMC101|English for Technical Writing|3
HSMC102|Universal Human Values-II|3
AU-102|Sports and Yoga|0`),
  3: S(20, `
ECT-201|Electronic Devices|3
ECP-202|Electronic Devices Lab|1
ECT-203|Digital System Design|3
ECP-204|Digital System Design Lab|1
ECT-205|Signals and Systems|3
ECT-206|Network Theory|3
ECT-207|Probability Theory and Stochastic Processes|3
BST-206|Nano-science Technology|3
AU-203|Indian Constitution & Knowledge Systems|0`),
  4: S(20, `
ECT-208|Analog Circuits|3
ECP-209|Analog Circuits Lab|1
ECT-210|Microcontrollers|3
ECP-211|Microcontrollers Lab|1
ECT-212|Analog and Digital Communication|3
ECP-213|Analog and Digital Communication Lab|1
PRJ EC-201|Micro Project|2
ESCT-206|Numerical Techniques|3
HSMC-203|Life Skills|3
AU-204|Environmental Science|0`),
  5: S(23, `
ECT-314|Digital Signal Processing|4
ECP-315|Digital Signal Processing Lab|1
ECT-316|Electromagnetic Waves|4
ECP-317|Electromagnetic Waves Lab|1
ECT-318|Computer Architecture|3
ECT-319|Control Systems|3
ECT-320|Embedded Systems|3
ECP-321|Embedded Systems Lab|1
HSMC-304|Total Quality Management|3
AU-305|Professional Ethics|0`),
  6: S(21, `
ECT-22|Computer Networks|3
ECP-23|Computer Networks Lab|1
ECT-24|VLSI Design|3
ECP-25|VLSI Design Lab|1
ECT-26|Mobile Communication and Networks|4
PECT-1|Program Elective-1|3|elective
OECT-1|Open Elective-1|3|elective
PRJ EC-302|Mini Project|3`),
  7: S(18, `
PECT-2|Program Elective-2|3|elective
PECT-3|Program Elective-3|3|elective
OECT-2|Open Elective-2|3|elective
OECT-3|Open Elective-3|3|elective
HSMC-405|Entrepreneurship Development|3
SEM EC-27|Seminar|1
INT EC-28|Internship|2`),
  8: S(18, `
PECT-04|Program Elective-4|3|elective
OECT-04|Open Elective-4|3|elective
PRJ EC-403|Project|12`),
};

export const DEFAULT_SYLLABUS = {
  CSE: { name: 'Computer Science and Engineering', sems: CSE },
  IT: { name: 'Information Technology', sems: IT },
  ECE: { name: 'Electronics and Communication Engineering', sems: ECE },
  AIDS: { name: 'Artificial Intelligence and Data Science', sems: AIDS },
  BME: { name: 'Biomedical Engineering', sems: BME },
};
