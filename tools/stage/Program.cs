using Movo;
using Staging;

// front <port> <worlds>: what people and tests open. world <number> <port of the made-up services>: one movo behind it
if (args is ["world", var number, var port]) await new World(int.Parse(number), int.Parse(port)).Run();
else await new Front(int.Parse(args.ElementAtOrDefault(1) ?? "6700"), int.Parse(args.ElementAtOrDefault(2) ?? "5")).Run();
